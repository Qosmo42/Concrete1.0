import type { SupportedLanguage } from './types.ts';

export type SampleCategory = 'Valid Demo' | 'Syntax Error' | 'Undefined Variable' | 'Logic Bug';

export interface CodeSample {
  id: string;
  title: string;
  language: SupportedLanguage;
  category: SampleCategory;
  description: string;
  code: string;
}

export const CODE_SAMPLES: CodeSample[] = [
  {
    id: 'py-valid-basics',
    title: 'Shopping Cart Total (Valid)',
    language: 'Python',
    category: 'Valid Demo',
    description: 'Clean beginner Python program with variables, list loop, and formatted output.',
    code: `prices = [12.50, 8.00, 4.50]
total = 0

for price in prices:
    total = total + price

print("Total due:", total)`,
  },
  {
    id: 'py-syntax-bug',
    title: 'Loop & Missing Colon (Syntax Error)',
    language: 'Python',
    category: 'Syntax Error',
    description: 'Common beginner syntax mistake: missing colon after if statement and wrong indentation.',
    code: `score = 85

if score >= 80
print("Great job!")
else:
    print("Keep practicing!")`,
  },
  {
    id: 'js-undefined-var',
    title: 'Greeting Typo (Undefined Variable)',
    language: 'JavaScript',
    category: 'Undefined Variable',
    description: 'Classic undefined variable bug where a variable is used before being declared.',
    code: `function greetUser(name) {
  const greeting = "Welcome back, " + userName;
  return greeting;
}

console.log(greetUser("Maya"));`,
  },
  {
    id: 'py-logic-off-by-one',
    title: 'Countdown Loop (Logic Bug)',
    language: 'Python',
    category: 'Logic Bug',
    description: 'Runs cleanly without crashing, but the loop condition skips printing 1.',
    code: `count = 5

while count > 1:
    print("T-minus", count)
    count = count - 1

print("Liftoff!")`,
  },
  {
    id: 'java-average',
    title: 'Integer Division Trap (Java)',
    language: 'Java',
    category: 'Logic Bug',
    description: 'Dividing two integers in Java drops the decimal part unexpectedly.',
    code: `public class GradeCalc {
    public static void main(String[] args) {
        int sum = 5;
        int count = 2;
        double average = sum / count;
        System.out.println("Average: " + average);
    }
}`,
  },
  {
    id: 'cpp-loop-sum',
    title: 'Array Sum (C++)',
    language: 'C++',
    category: 'Valid Demo',
    description: 'Looping through a vector of numbers and accumulating their sum.',
    code: `#include <iostream>
#include <vector>
using namespace std;

int main() {
    vector<int> nums = {3, 6, 9};
    int sum = 0;
    for (int n : nums) {
        sum += n;
    }
    cout << "Sum: " << sum << endl;
    return 0;
}`,
  },
  {
    id: 'c-pointer-intro',
    title: 'Basic Pointer Swap (C)',
    language: 'C',
    category: 'Valid Demo',
    description: 'Shows how pointers pass memory addresses to modify variables.',
    code: `#include <stdio.h>

void addTen(int *num) {
    *num = *num + 10;
}

int main() {
    int score = 15;
    addTen(&score);
    printf("Score: %d\\n", score);
    return 0;
}`,
  },
  {
    id: 'ts-interface-user',
    title: 'Typed User Badge (TypeScript)',
    language: 'TypeScript',
    category: 'Valid Demo',
    description: 'TypeScript interface with an optional property and helper function.',
    code: `interface Learner {
  name: string;
  streakDays: number;
}

function formatStreak(learner: Learner): string {
  return \`\${learner.name} has coded for \${learner.streakDays} days!\`;
}

console.log(formatStreak({ name: "Alex", streakDays: 7 }));`,
  },
  {
    id: 'html-card',
    title: 'Profile Card (HTML)',
    language: 'HTML',
    category: 'Syntax Error',
    description: 'Unclosed tag and missing alt attribute on an image.',
    code: `<section class="profile-card">
  <h2>Maya Lin</h2>
  <p>Learning web development step by step.
  <a href="/projects">View Projects</a>
</section>`,
  },
  {
    id: 'css-flex-center',
    title: 'Flexbox Centering (CSS)',
    language: 'CSS',
    category: 'Valid Demo',
    description: 'Centers an element vertically and horizontally using Flexbox.',
    code: `.card-wrapper {
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 240px;
  gap: 16px;
}`,
  },
];

export const CONCEPT_TOPICS = [
  'Variables & Data Types',
  'Functions',
  'Loops',
  'Conditional Statements',
  'Arrays & Lists',
  'Strings',
  'Recursion',
  'Object-Oriented Programming',
  'Classes & Objects',
  'Pointers',
  'Data Structures',
  'Algorithms',
  'Memory Management',
] as const;

export const MENTOR_STARTER_PROMPTS = [
  "Explain this like I'm five.",
  'Why is this line necessary?',
  'Can you explain this using a real-world example?',
  'What happens if I change the main variable?',
  'Why might my output look different than expected?',
] as const;
