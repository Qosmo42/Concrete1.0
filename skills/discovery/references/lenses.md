# Lenses for generators

Give each generator one lens, the problem, the hard constraints, the evidence and the board's TABOO list,
nothing else: no other generator's ideas, no worked examples. Tell it:

> Other generators work on this problem at the same time, each from a lens of its own, and a judge then
> discards every idea that repeats a TABOO or another idea. Yours: LENS. Start there and stay there while it
> yields mechanisms; leave the rest to the others. Write each idea with
> `board.py write IDEA "mechanism=... | cell=... | kill_test=..." --by LENS`. An idea without a kill test
> that could fail on the data at hand is not an idea.

| Lens | The instruction |
|---|---|
| remove | Name the resource every current approach relies on. Assume it is gone. What still reaches the outcome? |
| invert | Reverse the direction of work: who acts, what is input and output, push or pull, before or after. |
| adversary | You are the party that profits from the current approach failing. What do you exploit, and how would the system see you first? |
| limit | Derive the best possible outcome from first principles. Name what separates the current result from it: information, method or cost. Attack the largest gap. |
| tenfold | Demand ten times the outcome, not ten percent. Which approach would have to be abandoned entirely? |
| transfer | Pick a distant field that solved a problem with the same shape. Map its actors, its resource and its failure condition onto this one; drop the analogy if any mapping breaks. |
| gap | Run `board.py gaps` and place an idea in a cell nobody touched. |
| unused | List information already computed, recorded or paid for but not used in the decision. Build on one. |

A task may add lenses of its own. Pick lenses whose answers would differ; two lenses that keep producing the
same mechanism are one lens.
