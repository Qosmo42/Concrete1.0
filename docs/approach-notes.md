# Approach notes

How each of the 12 user-defined functions in `Mapping/Mapping.mfd` was built, including the wrong turns and how they were caught. The same notes are stored as comments inside the mapping, next to each function.

All 12 transformations produce output that matches `OutputFile/Expected_Output_Entries.xml` exactly.

## 0. SubString (pre-built example from the task)

Given as the worked example. substring(Value, 2, 6) extracts characters 2-7 from "ABCDEFGHIJKLM", giving "BCDEFG". Used as the template for every other transformation's gate (Key comparison + filter).

## 1. CountValues

Gate filters the 3 Entries where Key="CountValues". count() on the filtered Values gives 3, string() converts it for the output field.

## 2. Splitting

Gate filters the single "Only one word per value." entry. tokenize(Value," ") splits on spaces, producing 5 separate Value items under the same Entry.

## 3. CountAllUppercaseCharacters

Three attempts before landing on the right one.

First try: used translate() to strip non-uppercase characters, then fed the result into count(). This happened to give the right answer ("1"), but only by luck - count() counts how many STRINGS you give it, and translate() always returns exactly one string, so count() was really just saying "1 string", not "1 uppercase letter". Would have been wrong on any sentence with 0 or 2+ capitals.

Second try fixed that (string-length() instead of count()) but the translate() character list was typed out by hand to match this one exact sentence - not a real rule, just a list of what happened to need removing here.

Final version: tokenize-regexp(Value, "[^A-Z]+") splits the string on any run of non-uppercase characters, leaving only the uppercase chunks behind. string-length() on each chunk, then sum() adds them up. This is a real rule (keep only A-Z) rather than a list of characters to remove, so it holds up on other input. Tested this specifically with "A Big CAT" (three separate uppercase chunks, 5 letters total) before trusting it - got 5, confirming it wasn't a repeat of the first mistake.

## 4. DuplicateEntry

replicate-item(Entry, 2) duplicates the whole Entry twice. Had to switch the UDF to non-inlined for this - MapForce prompts for this automatically once you wire a root-level duplication like this.

Real gotcha: duplicating the root Entry does NOT automatically carry Key and Value along with it. First attempt gave two empty Entries. Key and Value need their own separate, explicit connections from the input to the output, in parallel with the replicate-item connection.

## 5. FormatDate_Level_3

"20.07.2023" -> "07/20/2023". Three substring() calls pull out Day (chars 1-2), Month (chars 4-5), Year (chars 7-10), using MapForce's 1-based indexing. concat() reassembles them in the new order with "/" separators. concat starts with only 2 parameters - had to click its (+) button three times to get to 5.

## 6. Sum

Four separate Entries (3, 6, 2, 9) all share Key="Sum". sum() adds them to 20, feeds straight into the output Value (MapForce converts the number to a string automatically here - no explicit string() needed, confirmed by testing).

Since 4 entries collapse into 1 output, there's no single source Key to point to - mapped Key from a constant ("Sum") instead of from the input.

## 7. RemoveLeadingZeros_Level_3

"0000.010" -> "0.010". Split at the decimal point with substring-before/ substring-after. The integer part goes through number() then string() to strip the leading zeros. The decimal part is deliberately NOT converted through number() - kept as a plain string so the trailing zero survives (number() would have turned "010" into "10" and lost it). concat() puts them back together with the "." in between.

## 8. Pattern_Level_3

5 values in (A123, B43252, AA21DS12F, C1244, A41FF3), only the ones with 4+ consecutive digits should pass through (B43252, C1244).

Needed two filters chained together - one for the Key gate, a second one testing match-pattern(Value, pattern) and only letting the match through. First attempt fed match-pattern's true/false result straight to the output, which just printed the word "true"/"false" as the Value - a second filter, gated by that true/false result, is what actually decides whether to pass the original string through.

Then hit two real bugs in a row: the regex constant had gotten corrupted by smart/curly quotes somewhere along the way (fixed by retyping it with plain straight quotes), and even after that, match-pattern needs a FULL-STRING match - the pattern "[0-9]{4,}" alone only matches if the ENTIRE string is digits. Had to use ".*[0-9]{4,}.*" to allow letters before and after the digit run. Verified with isolated tests (feeding match-pattern a hardcoded "B43252" and a hardcoded "A123" separately) before trusting it in the full pipeline.

## 9. SortNumericValues

This one took the longest, and the final solution isn't the one originally planned.

Input has a duplicate value (6 appears twice among 14,6,3,532,99,4,6), so a naive "remove every item equal to the minimum" approach would wrongly delete both 6's the moment 6 becomes the minimum during sorting.

Designed a recursive selection-sort to handle this properly (worked the algorithm out in Java first to be sure the logic was right): find the minimum, remove only its first occurrence by POSITION rather than by value, recursively sort what's left, put the minimum first. Built this in MapForce as a self-calling UDF, correctly diagnosed and fixed a real bug where the recursive call never actually stopped calling itself - and then it crashed MapForce on execution anyway. Tried two more structurally different versions of essentially the same recursive idea. All three crashed MapForce during execution, not because the logic was wrong, but because self-recursive UDFs that return a growing list (rather than one single value) seem to be unstable in this environment.

After three crashes, switched to MapForce's built-in Sort component instead - no recursion needed at all, it just handles duplicates correctly by reordering rather than deleting. One real snag along the way: Sort's "key" input refused a connection that had been routed through a filter first, with the error "key must be a function of the node input". Fixed by converting the values to numbers BEFORE filtering, then feeding that same already-numeric, already-filtered value directly into both the sort target and the sort key.

Final result is correct (3,4,6,6,14,99,532) and stable. The recursive approach was the "intended" one going by the task's own hint about checking Inlined use for recursive functions, but a correct, working answer that doesn't crash the tool was chosen over a more elegant one that does.

## 10. Endboss_Test_1

"(3)" -> "(((1)(1))((1)(1)))". Worked out the recursion rule by hand first: expand(1)="1", expand(n)="(" + expand(n-1) + ")(" + expand(n-1) + ")", and manually traced it against both of the task's given examples before writing any MapForce logic.

Built this as a genuinely recursive function, Expand(n) - a standalone UDF that calls itself twice, converted to non-inlined (required for any self-calling function in MapForce). Tested it in isolation first (Expand(1)="1", Expand(3)="((1)(1))((1)(1))") before relying on it anywhere else.

First version of the actual transformation used substring(Value, 2, 1) to grab the one digit out of "(3)" directly - correct output, but only because this one input happens to have exactly one digit in a fixed spot. Caught this before submitting (see Endboss_Test_2 below) and rebuilt it properly: split the whole string into individual characters, run each one through a new helper, ProcessChar(c), which expands it if it's a digit or leaves it alone if it's a bracket, then rejoin all the characters back into one string in order. This version makes no assumption about how many digits there are or where they sit.

Also hit a duplication issue where the output showed the correct answer alongside a bunch of empty extra entries - fixed with a cleanup filter that only lets an entry through when it actually has content, same approach used again in Sort.

## 11. Endboss_Test_2

Same rule as Endboss_Test_1, different input: "((4)(2))" -> two separate digits, at different nesting depths. This is exactly the kind of input that would have broken the old substring(Value, 2, 1) shortcut - the transformation's own comment even says as much: "Same thing as before, just to test if your function really worked."

Since Endboss_Test_1 had already been rebuilt to genuinely handle any number of digits at any position (tokenize into characters, run each through ProcessChar, rejoin), the exact same logic - just with the Key constant swapped - solved this one correctly on the very first attempt.

## Patterns that came up again and again

- Mapping Key or Value straight from the raw, ungated input (instead of from a constant or from something that's already passed through your own filter) leaks data from every OTHER transformation into your output. Hit this more than once before it became second nature to avoid. - A result that looks correct on the first test isn't necessarily correct for the right reason - CountAllUppercaseCharacters' count() mistake and the substring shortcut in Endboss_Test_1 both "worked" the first time while actually being wrong in general. Worth testing a second, harder case before trusting a fix. - When something doesn't behave as expected, building a small, isolated test (hardcoded inputs, a throwaway output box) to check ONE specific assumption was consistently faster than guessing repeatedly at the real transformation.
