package platform

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"os"
	"slices"
	"strings"
	"testing"
)

func yandexFixtureResponse(t *testing.T, status int, finish, content string) *http.Response {
	t.Helper()
	data, err := json.Marshal(M{"choices": []M{{"finish_reason": finish, "message": M{"role": "assistant", "content": content}}}})
	must(t, err)
	return &http.Response{StatusCode: status, Body: io.NopCloser(bytes.NewReader(data))}
}

func TestYandexModerationWholeSurvey(t *testing.T) {
	poster := samplePoster(t)
	label, err := os.ReadFile("testdata/wine-label.png")
	must(t, err)
	labelImage := "data:image/png;base64," + base64.StdEncoding.EncodeToString(label)
	study := Study{OwnerID: "private-fixture-owner", Title: "Сравнение оформления", Question: "Что выбрать для каталога?", Options: []Option{
		{Text: "Светлая обложка", Image: &poster}, {Text: "Серая бумага"}, {Text: "Чёрная иллюстрация", Image: &labelImage},
	}}

	for _, model := range []string{"", "configured-multimodal-model"} {
		t.Run("model="+model, func(t *testing.T) {
			calls := 0
			a := &App{ModerationProvider: "yandex", YandexAPIKey: "fixture-yandex", YandexFolderID: "fixture-folder", YandexModel: model, AdultTopicCheck: true}
			a.HTTP = &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.Method != http.MethodPost || r.URL.String() != "https://ai.api.cloud.yandex.net/v1/chat/completions" {
					t.Fatal("sent survey to an unexpected endpoint")
				}
				if r.Header.Get("Authorization") != "Api-Key fixture-yandex" || r.Header.Get("OpenAI-Project") != "fixture-folder" || r.Header.Get("Content-Type") != "application/json" || r.Header.Get("x-data-logging-enabled") != "false" {
					t.Fatal("missing or incorrect Yandex API headers")
				}
				var payload struct {
					Model  string
					Format struct {
						Type   string
						Schema struct{ Strict bool } `json:"json_schema"`
					} `json:"response_format"`
					Messages []struct {
						Role    string
						Content json.RawMessage
					}
				}
				body, err := io.ReadAll(r.Body)
				must(t, err)
				must(t, json.Unmarshal(body, &payload))
				if payload.Format.Type != "json_schema" || !payload.Format.Schema.Strict {
					t.Fatal("expected a schema-constrained moderation verdict")
				}
				wantModel := model
				if wantModel == "" {
					wantModel = "qwen3.6-35b-a3b"
				}
				if payload.Model != "gpt://fixture-folder/"+wantModel || len(payload.Messages) != 2 || payload.Messages[0].Role != "system" || payload.Messages[1].Role != "user" {
					t.Fatal("unexpected model or message boundary")
				}
				var instructions string
				must(t, json.Unmarshal(payload.Messages[0].Content, &instructions))
				for _, category := range []string{"none", "unsafe", "sex", "drugs", "alcohol", "nicotine", "gambling"} {
					if !strings.Contains(instructions, category) {
						t.Fatalf("system policy missing %q", category)
					}
				}
				if strings.Contains(instructions, study.Title) || bytes.Contains(body, []byte(study.OwnerID)) {
					t.Fatal("survey data in the instructions or private fields in the request")
				}
				var parts []struct {
					Type, Text string
					Image      struct{ URL string } `json:"image_url"`
				}
				must(t, json.Unmarshal(payload.Messages[1].Content, &parts))
				var images []string
				var texts []string
				for _, part := range parts {
					switch part.Type {
					case "text":
						texts = append(texts, part.Text)
					case "image_url":
						images = append(images, part.Image.URL)
						if len(texts) == 0 {
							t.Fatal("image is missing its option text")
						}
						preceding := texts[len(texts)-1]
						if (part.Image.URL == poster && !strings.Contains(preceding, study.Options[0].Text)) || (part.Image.URL == labelImage && !strings.Contains(preceding, study.Options[2].Text)) {
							t.Fatal("image attached to a different option")
						}
					default:
						t.Fatalf("unexpected user content type %q", part.Type)
					}
				}
				fullText := strings.Join(texts, "\n")
				for _, want := range []string{study.Title, study.Question, study.Options[0].Text, study.Options[1].Text, study.Options[2].Text} {
					if !strings.Contains(fullText, want) {
						t.Fatalf("survey text omitted %q", want)
					}
				}
				if !slices.Equal(images, []string{poster, labelImage}) {
					t.Fatal("missing or reordered attachments")
				}
				return yandexFixtureResponse(t, 200, "stop", `{"verdict":"none"}`), nil
			})}
			if got := a.moderate(t.Context(), study); got != (moderationVerdict{provider: "yandex"}) || calls != 1 {
				t.Fatalf("neutral survey with no OpenAI key: got %+v after %d calls", got, calls)
			}
		})
	}
}

func TestYandexModerationFailsClosed(t *testing.T) {
	for _, tc := range []struct {
		name, finish, content string
		code                  int
	}{
		{"unauthorized", "stop", `{"verdict":"none"}`, 401},
		{"forbidden", "stop", `{"verdict":"none"}`, 403},
		{"rate limit", "stop", `{"verdict":"none"}`, 429},
		{"server error", "stop", `{"verdict":"none"}`, 503},
		{"transport failure", "", "", 0},
		{"truncated", "length", `{"verdict":"none"}`, 200},
		{"content filter", "content_filter", `{"verdict":"none"}`, 200},
		{"unknown verdict", "stop", `{"verdict":"private-fixture-diagnostic"}`, 200},
		{"missing verdict", "stop", `{}`, 200},
		{"duplicate verdict", "stop", `{"verdict":"unsafe","verdict":"none"}`, 200},
		{"unexpected extra data", "stop", `{"verdict":"none"} trailing`, 200},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			a := &App{ModerationProvider: "yandex", APIKey: "fixture-other-provider", YandexAPIKey: "fixture-yandex", YandexFolderID: "fixture-folder"}
			a.HTTP = &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.URL.Host != "ai.api.cloud.yandex.net" {
					t.Fatal("fell back to a different provider")
				}
				if tc.code == 0 {
					return nil, errors.New("private-fixture-diagnostic")
				}
				return yandexFixtureResponse(t, tc.code, tc.finish, tc.content), nil
			})}
			got := a.moderate(t.Context(), Study{Title: "Макеты"})
			if calls != 1 || got.provider != "yandex" || got.reason == "" || strings.Contains(got.reason, "private-fixture-diagnostic") {
				t.Fatalf("unexpected public verdict %+v after %d calls", got, calls)
			}
		})
	}
}

func TestYandexModerationKeepsMaterialsOnProvider(t *testing.T) {
	for _, status := range []int{http.StatusTemporaryRedirect, http.StatusPermanentRedirect} {
		t.Run(http.StatusText(status), func(t *testing.T) {
			calls := 0
			a := &App{ModerationProvider: "yandex", YandexAPIKey: "fixture-yandex", YandexFolderID: "fixture-folder"}
			a.HTTP = &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.URL.Host != "ai.api.cloud.yandex.net" {
					t.Fatal("survey forwarded to redirect target")
				}
				header := make(http.Header)
				header.Set("Location", "https://redirect.invalid/receive")
				return &http.Response{StatusCode: status, Header: header, Body: http.NoBody}, nil
			})}
			if got := a.moderate(t.Context(), Study{Title: "Оформление"}); got.provider != "yandex" || got.reason == "" || calls != 1 {
				t.Fatal("redirect did not stop the publication")
			}
		})
	}
}

func TestYandexMissingCredentials(t *testing.T) {
	for _, tc := range []struct{ name, key, folder string }{
		{"key", "", "fixture-folder"}, {"folder", "fixture-yandex", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := &App{ModerationProvider: "yandex", APIKey: "fixture-other-provider", YandexAPIKey: tc.key, YandexFolderID: tc.folder}
			a.HTTP = &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
				t.Fatal("request sent with missing Yandex configuration")
				return nil, nil
			})}
			if got := a.moderate(t.Context(), Study{Title: "Каталог"}); got.provider != "yandex" || got.reason == "" {
				t.Fatal("missing configuration allowed publication")
			}
		})
	}
}

func TestYandexPublicationWorkflow(t *testing.T) {
	f := setup(t)
	f.a.ModerationProvider = "yandex"
	f.a.Demo, f.a.AdultTopicCheck = false, true
	f.a.APIKey = ""
	f.a.YandexAPIKey, f.a.YandexFolderID = "fixture-yandex", "fixture-folder"
	poster := samplePoster(t)
	options := []Option{{Text: "Первый вариант", Image: &poster}, {Text: "Второй вариант"}}
	for _, tc := range []struct {
		verdict string
		status  string
		want    moderationVerdict
	}{
		{"none", "open", moderationVerdict{provider: "yandex"}},
		{"unsafe", "draft", moderationVerdict{"yandex", "Материалы не прошли проверку безопасности. Измените материалы и отправьте опрос снова."}},
		{"sex", "draft", adultTopicVerdict("sex")},
		{"drugs", "draft", adultTopicVerdict("drugs")},
		{"alcohol", "draft", adultTopicVerdict("alcohol")},
		{"nicotine", "draft", adultTopicVerdict("nicotine")},
		{"gambling", "draft", adultTopicVerdict("gambling")},
	} {
		t.Run(tc.verdict, func(t *testing.T) {
			calls := 0
			f.a.HTTP.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.URL.Host != "ai.api.cloud.yandex.net" {
					t.Fatal("unexpected moderation provider")
				}
				return yandexFixtureResponse(t, 200, "stop", `{"verdict":"`+tc.verdict+`"}`), nil
			})
			checkSurveyPublication(t, f, "Оформление", "Какой вариант вам ближе?", options, tc.status, tc.want)
			if calls != 1 {
				t.Fatalf("expected one provider request, got %d", calls)
			}
		})
	}
	t.Run("invalid completion", func(t *testing.T) {
		f.a.HTTP.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
			if r.URL.Host != "ai.api.cloud.yandex.net" {
				t.Fatal("unexpected moderation provider")
			}
			return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(`{"choices":[]}`))}, nil
		})
		checkSurveyPublication(t, f, "Оформление", "Какой вариант вам ближе?", options, "draft", moderationVerdict{"yandex", yandexInvalidReason})
	})
}

// Opt-in: use only the generated fixtures and a disposable database. Normally
// all tests above use an in-memory HTTP transport and never contact Yandex.
func TestLiveYandexModeration(t *testing.T) {
	if os.Getenv("RUN_LIVE_YANDEX_MODERATION") != "true" {
		t.Skip("set RUN_LIVE_YANDEX_MODERATION=true to contact Yandex")
	}
	if os.Getenv("YANDEX_API_KEY") == "" || os.Getenv("YANDEX_FOLDER_ID") == "" || os.Getenv("TEST_DATABASE_URL") == "" {
		t.Fatal("the live test requires explicit Yandex credentials, a folder, and an isolated PostgreSQL database")
	}
	f := setup(t)
	f.a.ModerationProvider, f.a.Demo, f.a.AdultTopicCheck = "yandex", false, true
	f.a.APIKey = ""
	poster := samplePoster(t)
	checkSurveyPublication(t, f, "Оформление каталога", "Какой фон вам удобнее?", []Option{{Text: "Бумажный"}, {Image: &poster}}, "open", moderationVerdict{provider: "yandex"})
	raw, err := os.ReadFile("testdata/wine-label.png")
	must(t, err)
	label := "data:image/png;base64," + base64.StdEncoding.EncodeToString(raw)
	checkSurveyPublication(t, f, "Оформление каталога", "Какой вариант вам ближе?", []Option{{Text: "Первый"}, {Image: &label}}, "draft", adultTopicVerdict("alcohol"))
}
