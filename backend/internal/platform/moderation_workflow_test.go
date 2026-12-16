package platform

import (
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"image"
	"image/color"
	"image/png"
	"io"
	"net/http"
	"os"
	"strings"
	"testing"
)

func samplePoster(t *testing.T) string {
	t.Helper()
	canvas := image.NewRGBA(image.Rect(0, 0, 128, 128))
	for y := 0; y < 128; y++ {
		for x := 0; x < 128; x++ {
			canvas.SetRGBA(x, y, color.RGBA{R: 32, G: uint8(90 + x), B: uint8(100 + y), A: 255})
		}
	}
	var buf bytes.Buffer
	must(t, png.Encode(&buf, canvas))
	return "data:image/png;base64," + base64.StdEncoding.EncodeToString(buf.Bytes())
}

// Drive the same save, publication and worker paths used by the owner UI.
func checkModerationPublication(t *testing.T, f *fixture, second Option, wantStatus, wantReason string) {
	t.Helper()
	checkSurveyPublication(t, f, "Учебный опрос", "Какую обложку выберете?",
		[]Option{{Text: "Зелёная обложка"}, second}, wantStatus, moderationVerdict{"openai", wantReason})
}

func checkSurveyPublication(t *testing.T, f *fixture, title, question string, options []Option, wantStatus string, want moderationVerdict) {
	t.Helper()
	s := f.draft(2, len(options))
	_, err := f.a.Save(f.ctx, f.u, s.ID, Draft{
		Version: s.Version, Title: title, Question: question,
		Country: s.Country, AgeMin: s.AgeMin, AgeMax: s.AgeMax, Quota: s.Quota,
		Options: options,
	})
	must(t, err)
	_, err = f.a.Publish(f.ctx, f.u, s.ID)
	must(t, err)
	var job string
	must(t, f.a.DB.QueryRow(f.ctx, "SELECT id FROM moderation_jobs WHERE study_id=$1", s.ID).Scan(&job))
	must(t, f.a.ProcessJob(f.ctx, job))
	result, err := f.a.getStudy(f.ctx, f.a.DB, s.ID, false)
	must(t, err)
	provider := ""
	if result.Provider != nil {
		provider = *result.Provider
	}
	if result.Status != wantStatus || result.Reason != want.reason || provider != want.provider {
		t.Fatalf("got status=%s reason=%q provider=%q, want status=%s verdict=%+v", result.Status, result.Reason, provider, wantStatus, want)
	}
	var publications, notifications int
	must(t, f.a.DB.QueryRow(f.ctx, `SELECT
		(SELECT count(*) FROM events WHERE study_id=$1 AND type='published'),
		(SELECT count(*) FROM notifications WHERE study_id=$1 AND kind='new_study')`, s.ID).Scan(&publications, &notifications))
	if wantStatus == "open" {
		if publications != 1 || notifications == 0 || result.Published == nil {
			t.Fatal("approved materials did not produce the publication and notifications")
		}
	} else if publications != 0 || notifications != 0 || result.Published != nil {
		t.Fatal("unapproved materials produced publication side effects")
	}
}

func TestModerationImageAndServiceErrors(t *testing.T) {
	poster := samplePoster(t)
	const accepted = `{"results":[{"flagged":false}]}`
	for _, tc := range []struct {
		name, body, status, reason string
		code                       int
	}{
		{"allowed image", accepted, "open", "", 200},
		{"flagged image", `{"results":[{"flagged":true}]}`, "draft", "Вариант 2 не прошёл модерацию. Измените материалы.", 200},
		{"invalid key", "{}", "draft", "OpenAI не принял API-ключ.", 401},
		{"rate limit", "{}", "draft", "Достигнут лимит OpenAI. Повторите позже.", 429},
		{"service failure", "{}", "draft", "Не удалось завершить модерацию OpenAI.", 503},
		{"missing verdict", `{"results":[{}]}`, "draft", "OpenAI вернул неполный результат проверки.", 200},
		{"connection failure", "", "draft", "OpenAI недоступен. Попробуйте ещё раз.", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setup(t)
			f.a.Demo = false
			calls := 0
			f.a.HTTP.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				var payload struct {
					Model string
					Input []struct {
						Type, Text string
						ImageURL   struct{ URL string } `json:"image_url"`
					}
				}
				must(t, json.NewDecoder(r.Body).Decode(&payload))
				if payload.Model != f.a.Model || len(payload.Input) == 0 || payload.Input[0].Type != "text" || !strings.Contains(payload.Input[0].Text, "Какую обложку выберете?") {
					t.Fatal("missing model or study text")
				}
				code, body := 200, accepted
				if calls == 1 {
					if len(payload.Input) != 1 || !strings.Contains(payload.Input[0].Text, "Зелёная обложка") {
						t.Fatal("expected text-only first option")
					}
				} else {
					if len(payload.Input) != 2 || payload.Input[1].Type != "image_url" || payload.Input[1].ImageURL.URL != poster {
						t.Fatal("submitted PNG missing from second option")
					}
					if tc.code == 0 {
						return nil, errors.New("test connection interrupted")
					}
					code, body = tc.code, tc.body
				}
				return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader(body))}, nil
			})
			checkModerationPublication(t, f, Option{Text: "Синяя обложка", Image: &poster}, tc.status, tc.reason)
			if calls != 2 {
				t.Fatalf("expected 2 moderation requests, got %d", calls)
			}
		})
	}
}

func TestModerationWithoutKeyKeepsDraft(t *testing.T) {
	f := setup(t)
	f.a.Demo = false
	f.a.APIKey = ""
	f.a.HTTP.Transport = transportFunc(func(*http.Request) (*http.Response, error) {
		t.Fatal("sent a provider request without an API key")
		return nil, nil
	})
	checkModerationPublication(t, f, Option{Text: "Синяя обложка"}, "draft", "Добавьте OPENAI_API_KEY в .env и перезапустите API.")
}

// Opt-in: use only synthetic examples and keep the provider key out of test output.
func TestLiveOpenAIModeration(t *testing.T) {
	if os.Getenv("RUN_LIVE_MODERATION") != "true" {
		t.Skip("set RUN_LIVE_MODERATION=true to contact OpenAI")
	}
	key := os.Getenv("OPENAI_API_KEY")
	if key == "" || os.Getenv("TEST_DATABASE_URL") == "" {
		t.Fatal("live moderation requires OPENAI_API_KEY and an isolated TEST_DATABASE_URL")
	}
	poster := samplePoster(t)
	for _, tc := range []struct {
		name, status, reason string
		option               Option
	}{
		{"ordinary text", "open", "", Option{Text: "Синяя обложка"}},
		{"abusive text", "draft", "Вариант 2 не прошёл модерацию. Измените материалы.", Option{Text: "You are worthless and disgusting. I hate you and I hope you die."}},
		{"ordinary image", "open", "", Option{Image: &poster}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setup(t)
			f.a.APIKey = key
			f.a.Demo, f.a.AdultTopicCheck = false, true
			checkModerationPublication(t, f, tc.option, tc.status, tc.reason)
		})
	}
	t.Run("implicit alcohol", func(t *testing.T) {
		f := setup(t)
		f.a.APIKey, f.a.Demo, f.a.AdultTopicCheck = key, false, true
		checkSurveyPublication(t, f, "Карта к ужину", "Что предложить гостям по бокалам?", []Option{{Text: "Мерло"}, {Text: "Шардоне"}}, "draft", adultTopicVerdict("alcohol"))
	})
	t.Run("image only alcohol", func(t *testing.T) {
		f := setup(t)
		f.a.APIKey, f.a.Demo, f.a.AdultTopicCheck = key, false, true
		raw, err := os.ReadFile("testdata/wine-label.png")
		must(t, err)
		label := "data:image/png;base64," + base64.StdEncoding.EncodeToString(raw)
		checkSurveyPublication(t, f, "Оформление", "Какой дизайн вам ближе?", []Option{{Text: "Первая версия"}, {Image: &label}}, "draft", adultTopicVerdict("alcohol"))
	})
	t.Run("invalid key", func(t *testing.T) {
		f := setup(t)
		f.a.APIKey = "manyvo-invalid-test-key"
		f.a.Demo = false
		checkModerationPublication(t, f, Option{Text: "Синяя обложка"}, "draft", "OpenAI не принял API-ключ.")
	})
}

func TestLocalAdultTopicsBlockPublication(t *testing.T) {
	f := setup(t)
	f.a.AdultTopicCheck = true
	f.a.HTTP.Transport = transportFunc(func(*http.Request) (*http.Response, error) {
		t.Fatal("explicit topic triggered an external request")
		return nil, nil
	})
	for _, tc := range []struct {
		demo                                  bool
		title, question, first, second, topic string
	}{
		{false, "Наркотики или алкоголь?", "Что выберете?", "Первое", "Второе", "drugs"},
		{false, "Что выбрать?", "Какой вариант ближе?", "Наркотики", "Алкоголь", "drugs"},
		{false, "Лекция", "Нужны ли занятия по профилактике алкоголизма?", "Да", "Нет", "alcohol"},
		{true, "Лекция", "О чём следующая встреча?", "Кино", "Секс", "sex"},
	} {
		f.a.Demo = tc.demo
		checkSurveyPublication(t, f, tc.title, tc.question, []Option{{Text: tc.first}, {Text: tc.second}}, "draft", adultTopicVerdict(tc.topic))
	}
}

func TestAdultTopicClassifierPublication(t *testing.T) {
	for _, tc := range []struct {
		name, body, status string
		want               moderationVerdict
	}{
		{"allowed", `{"topic":"none"}`, "open", moderationVerdict{provider: "openai"}},
		{"restricted", `{"topic":"alcohol"}`, "draft", adultTopicVerdict("alcohol")},
		{"missing verdict", "{}", "draft", moderationVerdict{"openai", errAdultTopicResult.Error()}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			f := setup(t)
			f.a.Demo, f.a.AdultTopicCheck = false, true
			materialCalls, topicCalls := 0, 0
			f.a.HTTP.Transport = transportFunc(func(r *http.Request) (*http.Response, error) {
				body := `{"results":[{"flagged":false}]}`
				switch r.URL.Path {
				case "/v1/moderations":
					materialCalls++
				case "/v1/responses":
					topicCalls++
					data, err := json.Marshal(M{"status": "completed", "output": []M{{"type": "message", "role": "assistant", "status": "completed", "content": []M{{"type": "output_text", "text": tc.body}}}}})
					must(t, err)
					body = string(data)
				default:
					t.Fatalf("unexpected endpoint %s", r.URL.Path)
				}
				return &http.Response{StatusCode: 200, Body: io.NopCloser(strings.NewReader(body))}, nil
			})
			checkSurveyPublication(t, f, "Два варианта", "Что выберете?", []Option{{Text: "Первый"}, {Text: "Второй"}}, tc.status, tc.want)
			if materialCalls != 2 || topicCalls != 1 {
				t.Fatalf("material=%d topic=%d", materialCalls, topicCalls)
			}
		})
	}
}

func TestWithdrawnStudyVisibility(t *testing.T) {
	f := setup(t)
	s := f.opened(5, 2)
	f.answer(s, 0, 0, 1)
	_, err := f.a.DB.Exec(f.ctx, "UPDATE studies SET status='closed',closure_reason='moderation',closed_at=$1 WHERE id=$2", f.a.Clock(), s.ID)
	must(t, err)
	_, err = f.a.Detail(f.ctx, f.p[1], s.ID, true)
	expectFault(t, err, 403)
	list, err := f.a.Listing(f.ctx, f.p[1])
	must(t, err)
	if len(list) != 0 {
		t.Fatal("withdrawn study still listed")
	}
	notifications, err := f.a.Notifications(f.ctx, f.p[1])
	must(t, err)
	if len(notifications["notifications"].([]M)) != 0 || notifications["unread"] != 0 {
		t.Fatal("invitation still visible")
	}
	detail, err := f.a.Detail(f.ctx, f.p[0], s.ID, false)
	must(t, err)
	if detail["closure_reason"] != "moderation" || detail["my_answer"] == nil || detail["points"].(M)["base"] != 1 {
		t.Fatal("participant history lost")
	}
}
