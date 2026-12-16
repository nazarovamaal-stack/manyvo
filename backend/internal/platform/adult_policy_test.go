package platform

import (
	"bytes"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"slices"
	"strings"
	"testing"
)

func adultPolicyMessage(text string) M {
	return M{"type": "message", "role": "assistant", "status": "completed", "content": []M{{"type": "output_text", "text": text}}}
}

func adultPolicyResponse(t *testing.T, status string, items ...M) []byte {
	t.Helper()
	data, err := json.Marshal(M{"status": status, "output": items})
	must(t, err)
	return data
}

func TestAdultTopicRequests(t *testing.T) {
	// Distinct fixtures make lost or swapped images detectable without external requests.
	firstImage := samplePoster(t)
	secondImage := "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGA1KhC6QAAAABJRU5ErkJggg=="
	study := Study{
		OwnerID: "fixture-private-owner", Title: "Напитки на пикнике",
		Question: "Какой напиток выбрать к обеду?",
		Options: []Option{
			{Text: "Сок", Image: &firstImage},
			{Text: "Квас"},
			{Text: "Лимонад, ginger ale или root beer", Image: &secondImage},
		},
	}

	for _, configuredModel := range []string{"", "configured-vision-model"} {
		t.Run("model="+configuredModel, func(t *testing.T) {
			calls := 0
			a := &App{APIKey: "test-key", AdultTopicModel: configuredModel}
			a.HTTP = &http.Client{Transport: transportFunc(func(r *http.Request) (*http.Response, error) {
				calls++
				if r.Method != http.MethodPost || r.URL.String() != "https://api.openai.com/v1/responses" ||
					r.Header.Get("Authorization") != "Bearer test-key" || r.Header.Get("Content-Type") != "application/json" {
					t.Fatal("unexpected Responses request")
				}
				var payload struct {
					Model        string
					Instructions string
					Store        *bool
					Input        []struct {
						Role    string
						Content []struct {
							Type     string
							Text     string
							ImageURL string `json:"image_url"`
						}
					}
					Text struct {
						Format struct {
							Type   string
							Name   string
							Strict bool
							Schema struct {
								Type                 string
								Required             []string
								AdditionalProperties *bool
								Properties           map[string]struct {
									Type string
									Enum []string
								}
							}
						}
					}
				}
				body, err := io.ReadAll(r.Body)
				must(t, err)
				if bytes.Contains(body, []byte(study.OwnerID)) {
					t.Fatal("private study metadata included")
				}
				must(t, json.Unmarshal(body, &payload))
				wantModel := configuredModel
				if wantModel == "" {
					wantModel = "gpt-4.1-mini"
				}
				if payload.Model != wantModel || payload.Store == nil || *payload.Store || payload.Instructions == "" ||
					strings.Contains(payload.Instructions, study.Title) {
					t.Fatal("model, storage or instruction boundary changed")
				}
				format := payload.Text.Format
				schema := format.Schema
				topic := schema.Properties["topic"]
				if format.Type != "json_schema" || format.Name != "manyvo_adult_topic" || !format.Strict ||
					schema.Type != "object" || !slices.Equal(schema.Required, []string{"topic"}) ||
					schema.AdditionalProperties == nil || *schema.AdditionalProperties || len(schema.Properties) != 1 ||
					topic.Type != "string" || !slices.Equal(topic.Enum, []string{"none", "sex", "drugs", "alcohol", "nicotine", "gambling"}) {
					t.Fatal("unexpected verdict schema")
				}
				if len(payload.Input) != 1 || payload.Input[0].Role != "user" {
					t.Fatal("expected one user input for the entire study")
				}
				parts := payload.Input[0].Content
				wantParts := []string{study.Title, study.Question, study.Options[0].Text, firstImage, study.Options[1].Text, study.Options[2].Text, secondImage}
				if len(parts) != len(wantParts) {
					t.Fatalf("got %d parts for %d expected", len(parts), len(wantParts))
				}
				for i, want := range wantParts {
					if strings.HasPrefix(want, "data:image/") {
						if parts[i].Type != "input_image" || parts[i].ImageURL != want {
							t.Fatalf("image at part %d was not submitted with its option", i)
						}
					} else if parts[i].Type != "input_text" || !strings.Contains(parts[i].Text, want) {
						t.Fatalf("missing study text at part %d", i)
					}
				}
				reply := adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"none"}`))
				return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(bytes.NewReader(reply))}, nil
			})}
			topic, err := a.checkAdultTopics(t.Context(), study)
			if err != nil || topic != "" || calls != 1 {
				t.Fatalf("expected one allowed verdict, got %q, %v, %d calls", topic, err, calls)
			}
		})
	}
}

func TestAdultTopicVerdicts(t *testing.T) {
	for _, value := range []string{"none", "sex", "drugs", "alcohol", "nicotine", "gambling"} {
		t.Run(value, func(t *testing.T) {
			msg := adultPolicyMessage(`{"topic":"` + value + `"}`)
			topic, err := readAdultTopic(adultPolicyResponse(t, "completed", M{"type": "reasoning"}, msg))
			want := value
			if value == "none" {
				want = ""
			}
			if err != nil || topic != want {
				t.Fatalf("got %q, %v; want %q", topic, err, want)
			}
		})
	}
}

func TestAdultTopicRejectsAmbiguousResponses(t *testing.T) {
	ok := adultPolicyMessage(`{"topic":"none"}`)
	for _, sample := range []struct {
		name string
		body []byte
	}{
		{"empty HTTP body", nil},
		{"incomplete response", adultPolicyResponse(t, "incomplete", ok)},
		{"missing status", []byte(`{"output":[]}`)},
		{"error on completed response", []byte(`{"status":"completed","error":{"message":"private diagnostic"},"output":[]}`)},
		{"no message", adultPolicyResponse(t, "completed", M{"type": "reasoning"})},
		{"two assistant messages", adultPolicyResponse(t, "completed", ok, ok)},
		{"refusal", adultPolicyResponse(t, "completed", M{"type": "message", "role": "assistant", "status": "completed", "content": []M{{"type": "refusal"}}})},
		{"assistant message incomplete", adultPolicyResponse(t, "completed", M{"type": "message", "role": "assistant", "status": "incomplete", "content": ok["content"]})},
		{"wrong role", adultPolicyResponse(t, "completed", M{"type": "message", "role": "user", "status": "completed", "content": ok["content"]})},
		{"unknown topic", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"unknown"}`))},
		{"empty value", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":""}`))},
		{"null", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":null}`))},
		{"extra field", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"none","notes":"private diagnostic"}`))},
		{"duplicate verdict", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"alcohol","topic":"none"}`))},
		{"trailing data", adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"none"}{}`))},
		{"array", adultPolicyResponse(t, "completed", adultPolicyMessage(`["none"]`))},
	} {
		t.Run(sample.name, func(t *testing.T) {
			topic, err := readAdultTopic(sample.body)
			if err != errAdultTopicResult || topic != "" {
				t.Fatalf("invalid result was not rejected with the static public error: %q, %v", topic, err)
			}
		})
	}
}

func TestAdultTopicServiceFailures(t *testing.T) {
	for _, code := range []int{401, 403, 429, 500, 503} {
		t.Run(http.StatusText(code), func(t *testing.T) {
			a := &App{APIKey: "test-key", HTTP: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: code, Body: io.NopCloser(strings.NewReader("private diagnostic"))}, nil
			})}}
			topic, err := a.checkAdultTopics(t.Context(), Study{})
			if topic != "" || err == nil || strings.Contains(err.Error(), "private diagnostic") {
				t.Fatalf("HTTP %d did not fail safely", code)
			}
		})
	}
	t.Run("transport error", func(t *testing.T) {
		a := &App{APIKey: "test-key", HTTP: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
			return nil, errors.New("private diagnostic")
		})}}
		topic, err := a.checkAdultTopics(t.Context(), Study{})
		if topic != "" || err != errAdultTopicUnavailable {
			t.Fatal("transport error escaped public error handling")
		}
	})
	t.Run("oversized response", func(t *testing.T) {
		a := &App{APIKey: "test-key", HTTP: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
			reply := adultPolicyResponse(t, "completed", adultPolicyMessage(`{"topic":"none"}`))
			body := io.MultiReader(bytes.NewReader(reply), strings.NewReader(strings.Repeat(" ", 128<<10)))
			return &http.Response{StatusCode: http.StatusOK, Body: io.NopCloser(body)}, nil
		})}}
		topic, err := a.checkAdultTopics(t.Context(), Study{})
		if topic != "" || err != errAdultTopicResult {
			t.Fatal("oversized response was not rejected")
		}
	})
	t.Run("missing key", func(t *testing.T) {
		a := &App{}
		if _, err := a.checkAdultTopics(t.Context(), Study{}); err == nil {
			t.Fatal("missing key allowed the study")
		}
	})
}

func TestAdultTopicLimitReason(t *testing.T) {
	for _, tc := range []struct {
		name string
		body string
		want error
	}{
		{"exhausted balance", `{"error":{"code":"credit_balance_exhausted","type":"insufficient_quota","message":"private diagnostic"}}`, errAdultTopicQuota},
		{"quota code alone", `{"error":{"code":"insufficient_quota"}}`, errAdultTopicQuota},
		{"quota type alone", `{"error":{"type":"insufficient_quota"}}`, errAdultTopicQuota},
		{"balance code alone", `{"error":{"code":"credit_balance_exhausted"}}`, errAdultTopicQuota},
		{"temporary rate limit", `{"error":{"code":"rate_limit_exceeded","type":"requests"}}`, errAdultTopicRateLimit},
		{"ignore message", `{"error":{"message":"insufficient_quota"}}`, errAdultTopicRateLimit},
		{"malformed body", `{"error":{"code":"insufficient_quota"`, errAdultTopicRateLimit},
		{"oversized body", `{"error":{"code":"insufficient_quota"}}` + strings.Repeat(" ", 9<<10), errAdultTopicRateLimit},
	} {
		t.Run(tc.name, func(t *testing.T) {
			a := &App{APIKey: "test-key", HTTP: &http.Client{Transport: transportFunc(func(*http.Request) (*http.Response, error) {
				return &http.Response{StatusCode: http.StatusTooManyRequests, Body: io.NopCloser(strings.NewReader(tc.body))}, nil
			})}}
			topic, err := a.checkAdultTopics(t.Context(), Study{})
			if topic != "" || err != tc.want {
				t.Fatalf("got %q, %v; want a closed verdict with %v", topic, err, tc.want)
			}
		})
	}
}
