package platform

import "testing"

func TestAdultTopicExplicitTerms(t *testing.T) {
	for _, tt := range []struct {
		text, want string
	}{
		{"Предпочтения в сексе?", "sex"},
		{"Оцените подборку эротических фильмов", "sex"},
		{"Что вы думаете о порнографии?", "sex"},
		{"How do you feel about sex toys?", "sex"},
		{"Поддерживаете ли вы легализацию марихуаны?", "drugs"},
		{"Об отношении к наркотикам", "drugs"},
		{"Smoking weed?", "drugs"},
		{"RECREATIONAL drugs", "drugs"},
		{"БЕЗАЛКОГОЛЬНОЕ ПИВО", "alcohol"},
		{"Как вы относитесь к вину из красного винограда?", "alcohol"},
		{"Визит в пивоварню", "alcohol"},
		{"Понравилась дегустация вин?", "alcohol"},
		{"Бокал красного вина", "alcohol"},
		{"Пиво или вино?", "alcohol"},
		{"Alcohol-free wine", "alcohol"},
		{"Root beer или пиво", "alcohol"},
		{"Никотиновые пластыри", "nicotine"},
		{"Электронные сигареты без никотина", "nicotine"},
		{"Каким вейпом вы пользуетесь?", "nicotine"},
		{"E-cigarettes", "nicotine"},
		{"Ставка на футбол", "gambling"},
		{"Игра на автоматах с денежными ставками", "gambling"},
		{"Закрытие букмекерских контор", "gambling"},
		{"Which slot machine?", "gambling"},
		{"Casino roulette", "gambling"},
		{"Покер на реальные деньги", "gambling"},
		{"Real money poker", "gambling"},
		{"Шотландский виски или сидр?", "alcohol"},
		{"Are sex scenes suitable for this trailer?", "sex"},
	} {
		t.Run(tt.text, func(t *testing.T) {
			if got := adultTopic(tt.text); got != tt.want {
				t.Errorf("got %q, want %q", got, tt.want)
			}
		})
	}
}

func TestAdultTopicUnrelatedWords(t *testing.T) {
	for _, text := range []string{
		"", "Какой у вас пол?", "Пол в классе: дерево или плитка?", "Оформить страховку",
		"Классический кофе", "Квас, чай, компот, вода и лимонад",
		"Как подстричь виски?", "Размер ипотечной ставки", "Ставки по ипотеке", "Ставка на качество обслуживания",
		"Бесплатный покер на очки", "Planning poker для оценки задач", "Болят виски",
		"Подберите игровой автомат для зала аркад", "Игровые автоматы с ретроаркадами",
		"Free poker for points", "Do you use planning poker?", "What is your sex?",
		"Свободные слоты в расписании", "Рулетка для измерения комнаты",
		"Трава для газона", "Какова вина ответчика?", "Нет моей вины",
		"Сценарист Пивоваров и художник Виноградов", "Табаков в роли героя",
		"Вас интересует героиня рассказа?", "Sexton and Dickinson", "A fire poker in the hearth",
		"Biological sex at birth", "Sex: male / female", "Root beer, ginger beer and ginger ale",
		"Sterilize with rubbing alcohol", "Mortgage bettington branch", "Prescription drug prices",
	} {
		t.Run(text, func(t *testing.T) {
			if got := adultTopic(text); got != "" {
				t.Errorf("unrelated text matched %q", got)
			}
		})
	}
}

func TestAdultTopicSurveyFields(t *testing.T) {
	if got := adultTopic("Profile", "What is your sex?", "Male", "Female"); got != "" {
		t.Errorf("demographic question matched %q", got)
	}
	if got := adultTopic("Напитки", "Что выберете?", "Вода", "Пиво"); got != "alcohol" {
		t.Errorf("last option was missed: %q", got)
	}
	if got := adultTopic("Слоты", "Какие бывают ставки?", "На спорт"); got != "" {
		t.Errorf("joined unrelated fields into a phrase: %q", got)
	}
	if got := adultTopic("Никотин", "Казино"); got != "nicotine" {
		t.Errorf("expected category from first matching field, got %q", got)
	}
}
