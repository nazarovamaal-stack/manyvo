const forms = new Intl.PluralRules("ru");

export function points(value: number) {
  const form = forms.select(value);
  return (
    value +
    " " +
    (form === "one" ? "балл" : form === "few" ? "балла" : "баллов")
  );
}
