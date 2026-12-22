# Guide contract

Use plain Unicode, including readable linear formulas with parentheses. Preserve any symbols that change meaning. Keep features distinct and chapters as strings. Use "*" for course-wide sections omitted from chapter slices. Repeat the chapter ID for its answers. Globally number questions from 1 in order and provide answers in matching order. Encode visible origin and source in the text in the learner's language. Allowed origin codes are original, adapted and new. Other block types are subhead, text, formula and table (header plus rows of strings). Check the complete private guide before selecting a slice.

```json
{"title":"Review","lang":"en","sections":[
 {"chapter":"1","feature":"notes","heading":"Cost","blocks":[
  {"type":"formula","text":"C = p × q for a constant unit price"},
  {"type":"table","rows":[["Symbol","Meaning"],["q","Quantity"],["p","Unit price"]]}]},
 {"chapter":"1","feature":"questions","heading":"Practice","blocks":[
  {"type":"question","n":1,"point":"K1","origin":"new","text":"New exercise. Find C for p = 2 and q = 3."}]},
 {"chapter":"1","feature":"answers","heading":"Suggested solution","blocks":[
  {"type":"answer","n":1,"point":"K1","text":"C = 2 × 3 = 6."}]}
]}
```
