# Function wiring

The wiring of every function, drawn directly from `Mapping/Mapping.mfd`: each component at its saved position, with all its input and output ports and every connection (206 of 206).

How to read them: data flows from left to right. Blue boxes are the input and output structures, green boxes are MapForce functions and filters, purple boxes are calls to other user-defined functions, grey boxes are constants.

The drawings are generated with [`tools/render_mfd.py`](../tools/render_mfd.py), which reads the component positions, ports and connections from the .mfd file. They show the real structure of the mapping; the visual style is simplified compared with MapForce itself. Small constants are drawn as tags directly in front of the input they feed, and the approach notes stored as comments in the mapping are left out here; they are in [approach-notes.md](approach-notes.md).

Contents: [Main mapping](#main-mapping) · [0. SubString](#0-substring) · [1. CountValues](#1-countvalues) · [2. Splitting](#2-splitting) · [3. CountAllUppercaseCharacters](#3-countalluppercasecharacters) · [4. DuplicateEntry](#4-duplicateentry) · [5. FormatDate](#5-formatdate) · [6. Sum](#6-sum) · [7. RemoveLeadingZeros](#7-removeleadingzeros) · [8. Pattern](#8-pattern) · [9. SortNumericValues](#9-sortnumericvalues) · [10. Endboss_Test_1](#10-endboss_test_1) · [11. Endboss_Test_2](#11-endboss_test_2) · [Helper: ProcessChar (used by Endboss)](#helper-processchar-used-by-endboss) · [Helper: Expand (recursive, used by ProcessChar)](#helper-expand-recursive-used-by-processchar)

## Main mapping

![Main mapping wiring](wiring-diagrams/main-mapping.svg)

## 0. SubString

![0. SubString wiring](wiring-diagrams/SubString.svg)

## 1. CountValues

![1. CountValues wiring](wiring-diagrams/CountValues.svg)

## 2. Splitting

![2. Splitting wiring](wiring-diagrams/Splitting.svg)

## 3. CountAllUppercaseCharacters

![3. CountAllUppercaseCharacters wiring](wiring-diagrams/CountAllUppercaseCharacters.svg)

## 4. DuplicateEntry

![4. DuplicateEntry wiring](wiring-diagrams/DuplicateEntry.svg)

## 5. FormatDate

![5. FormatDate wiring](wiring-diagrams/FormatDate_Level_3.svg)

## 6. Sum

![6. Sum wiring](wiring-diagrams/Sum.svg)

## 7. RemoveLeadingZeros

![7. RemoveLeadingZeros wiring](wiring-diagrams/RemoveLeadingZeros_Level_3.svg)

## 8. Pattern

![8. Pattern wiring](wiring-diagrams/Pattern_Level_3.svg)

## 9. SortNumericValues

![9. SortNumericValues wiring](wiring-diagrams/SortNumericValues.svg)

## 10. Endboss_Test_1

![10. Endboss_Test_1 wiring](wiring-diagrams/Endboss_Test_1.svg)

## 11. Endboss_Test_2

![11. Endboss_Test_2 wiring](wiring-diagrams/Endboss_Test_2.svg)

## Helper: ProcessChar (used by Endboss)

![Helper: ProcessChar (used by Endboss) wiring](wiring-diagrams/ProcessChar.svg)

## Helper: Expand (recursive, used by ProcessChar)

![Helper: Expand (recursive, used by ProcessChar) wiring](wiring-diagrams/Expand.svg)
