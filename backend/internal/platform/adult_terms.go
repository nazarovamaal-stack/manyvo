package platform

import (
	"regexp"
	"strings"
	"unicode"
)

// Fields are normalized to space-separated words. A rule must consume whole
// words, including in Cyrillic (the regexp package's word boundaries are ASCII).
func topicWords(expressions ...string) *regexp.Regexp {
	return regexp.MustCompile(" (" + strings.Join(expressions, "|") + ") ")
}

var adultTerms = []struct {
	category string
	terms    *regexp.Regexp
}{
	{"sex", topicWords(
		"секс(а|у|е|ом)?", "сексуальн[а-я]+",
		"порно([гкфс][а-я]+)?", "эротик(а|и|у|е|ой)", "эротическ[а-я]+", "эротичн[а-я]+",
		"оргазм(а|ы|у|е|ом|ов)?", "проституци(я|и|ю|ей)", "стриптиз(а|у|е|ом)?",
		"полов(ой акт|ого акта|ому акту|ом акте|ым актом|ые акты|ых актах)", "полов(ая жизнь|ые отношения)", "интимн(ая близость|ые услуги|ые отношения)",
		"porn(ography|ographic)?", "erotica?", "sexually explicit", "sexting", "sexual intercourse",
		"sex (acts?|toys?|shops?|scenes?|life)", "(oral|anal|having|have) sex",
		"orgasms?", "striptease", "prostitution",
	)},
	{"drugs", topicWords(
		"наркотик(и|а|ам|ами|ах|ов|ом|у|е)?", "наркотическ[а-я]+", "наркозависим[а-я]+",
		"наркомани(я|и|ю|ей)", "марихуан(а|ы|е|у|ой)", "каннабис(а|у|ом|е)?",
		"кокаин(а|у|ом|е)?", "героин(а|у|ом|е)?", "гашиш(а|у|ом|е)?",
		"(мет)?амфетамин(а|у|ом|е|ы|ов)?", "экстази", "лсд", "мдма",
		"курить трав(у|ку)", "курени[ея] трав(ы|ки)", "употреблять трав(у|ку)",
		"(illicit|illegal|recreational) drugs?", "drug (use|abuse|addiction|trafficking)", "(taking|using) (ecstasy|meth)",
		"cannabis", "marijuana", "cocaine", "heroin", "hashish", "methamphetamine", "lsd", "mdma",
		"(smoke|smoking) weed",
	)},
	{"alcohol", topicWords(
		"алкогол(ь|я|ю|ем|е|изм[а-я]*|ьн[а-я]+)", "винодели(е|я|и|ем|ю)", "спиртн(ое|ого|ому|ым|ом|ые|ых)",
		"пив(о|а|у|е|ом)", "пивн(ой|ая|ые|ую|ое|ых|ого|ому|ым|ыми|ом)", "пивоварени(е|я|ю|ем|и)", "пивовар(ня|ни|ню|не|ней|ен)",
		"вино", "к вину", "вином", "вин(а|у|е|ом) из (красного |белого )?винограда",
		"(сорт[а-я]*|крепость|крепости|бокал[а-я]*|бутылк[а-я]*|вкус[а-я]*|дегустаци[а-я]+) вин(а|у|е|ом)?",
		"(красн|бел|сух|игрист|безалкогольн)(ого|ому|ым|ом|ые|ых) вин(а|у|е|ом)?",
		"водк(а|и|е|у|ой)", "(сорт[а-я]*|стакан[а-я]*|бутылк[а-я]+|ирландский|шотландский) виски", "виски с колой", "коньяк(а|у|е|ом|и|ов)?", "текил(а|ы|е|у|ой)",
		"шампанск(ое|ого|ому|им|ом)", "сидр(а|у|е|ом|ы|ов)?", "бренди",
		"ром (с колой|и кола)", "(темный|светлый|карибский) ром",
		"alcohol", "alcoholic", "beers?", "wines?", "vodka", "whiske?ys?", "champagne",
		"tequila", "liquors?", "bourbon", "cognac", "gin and tonic", "rum and (coke|cola)",
	)},
	{"nicotine", topicWords(
		"никотин(а|у|е|ом|ов[а-я]+)?", "сигарет(а|ы|е|у|ой|ам|ами|ах)?",
		"сигар(а|ы|е|у|ой|ам|ами|ах)?", "табак(а|у|е|ом)?", "табачн[а-я]+",
		"вейп(а|у|е|ом|ы|ов|ами|инг[а-я]*)?", "кальян(а|у|е|ом|ы|ов|ами)?", "снюс(а|у|е|ом)?",
		"курени(е|я|ю|ем|и)", "курить", "табакокурени(е|я|ю|ем|и)",
		"nicotine", "cigarettes?", "cigars?", "tobacco", "vapes?", "vaping", "hookahs?", "snus",
		"(quit|quitting|stop) smoking",
	)},
	{"gambling", topicWords(
		"казино", "(покер|блэкджек) на (реальные )?деньги", "букмекер(а|у|е|ом|ы|ов|ск[а-я]+)?",
		"азартн[а-я]+ игр(а|ы|у|е|ой|ам|ами|ах)?", "автомат[а-я]* (с денежными ставками|на деньги)",
		"став(ка|ки|ку|ок|кам|ками|ках) на (спорт|киберспорт|спортивн[а-я]+ событи[а-я]+|футбол|матч[аи]?|гонки|скачки|бокс|хоккей|исход)",
		"рулетк[а-я]+ (в казино|на деньги)", "выигрыш[а-я]* в рулетк[а-я]+",
		"casinos?", "(poker|blackjack) (for (real )?money|betting)", "real money (poker|blackjack)", "gambl(e|es|ing|ed|ers?)", "bookmakers?", "sports ?betting", "sportsbooks?",
		"bet(s|ting)? on (sports|races|football|horses)", "slot machines?", "casino roulette",
	)},
}

// These phrases have established unrelated meanings. Remove the phrase only;
// another explicit topic in the same field still participates in the check.
var neutralTerms = topicWords(
	"(root|ginger|birch) beers?", "ginger ales?",
	"(isopropyl|rubbing|denatured|benzyl|cetyl) alcohol",
)

// adultTopic recognizes explicit topic terms in a survey's title, question or
// individual options. Contextual phrases cannot cross those field boundaries.
func adultTopic(texts ...string) string {
	for _, text := range texts {
		words := strings.FieldsFunc(strings.ToLower(text), func(r rune) bool {
			return !unicode.IsLetter(r) && !unicode.IsDigit(r)
		})
		normalized := " " + strings.ReplaceAll(strings.Join(words, " "), "ё", "е") + " "
		// Adjacent neutral phrases share a boundary space.
		for neutralTerms.MatchString(normalized) {
			normalized = neutralTerms.ReplaceAllString(normalized, " _ ")
		}
		for _, rule := range adultTerms {
			if rule.terms.MatchString(normalized) {
				return rule.category
			}
		}
	}
	return ""
}
