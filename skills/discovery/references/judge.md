# Judge: does an idea repeat known work

Run the judge as a separate agent without tools after phase classify starts. Give it the idea and the TABOO
notes and earlier IDEA notes (`board.py read`), plus what lookup found for this idea, then:

> You do not propose anything. Judge whether the new IDEA repeats a mechanism already on the board or already
> known from the lookup.
>
> Same mechanism means the same causal chain: the same intervention changes the same process with the same
> observable effect. A different parameter, threshold, model family or data window on the same inputs is the
> same mechanism. A new source of information, a new moment of action or a new kind of action is not.
>
> - `none`: nothing on the board or in the lookup covers it.
> - `marginal`: a small part is the same mechanism.
> - `large`: most of it is the same mechanism as one note or one known work.
> - `complete`: it is entirely covered.
>
> End with one line: `VERDICT: <none|marginal|large|complete> <label such as T3 or I2, or a link, nothing for none>`.

Record it with `board.py write VERDICT "idea=I4 | overlap=large | with=T3"` for a note on the board, or
`known=<link>` for outside work. Only the latest verdict on an idea counts. A lens with two
`large` or `complete` verdicts is retired: the board refuses its further ideas and its budget goes to lenses
that still find new ground.
