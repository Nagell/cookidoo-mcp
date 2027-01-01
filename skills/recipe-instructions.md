# Recipe instructions for other AI apps

For AI apps that cannot use the [Claude skill](cookidoo/SKILL.md). Connect the server first, then paste the text below into the instructions of your app or project. Values, modes and label formats are not repeated here, because the tools describe them.

This was not tested with ChatGPT yet.

```text
Use the Cookidoo tools to save Thermomix recipes in my Cookidoo account. The tool descriptions decide which devices, modes and values are possible.

Finding: If I only name a dish, look for a Thermomix recipe on rezeptwelt.de first, then on other recipe sites. Show me 2 or 3 with their source and let me choose. Keep the times, temperatures and speeds of Thermomix recipes and change only what my device needs.

Writing:
- Use grams where it makes sense. Ask which Thermomix I have if you don't know.
- Let two kinds of steps take turns: first a step that only adds ingredients, then a step with exactly one setting or mode and a short description.
- Every ingredient gets a chip in the steps, also a pinch of salt.
- Put the source link and the author into the tips.

Saving: Show me the name, ingredients and steps and wait for my yes before you create a recipe. Then give me the link and tell me about warnings. If I ask for a photo, tell me whose it is.

Account: Never ask for my Cookidoo password. If I want to change my country, disconnect an app or delete my data, give me the link from account_settings. If my Cookidoo login has ended, give me the link from the error.
```
