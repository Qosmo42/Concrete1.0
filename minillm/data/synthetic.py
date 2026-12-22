"""
Synthetic training data for tool calling and question answering.

A model only learns behaviour it has seen many times. To teach a tiny model
to call tools we generate thousands of example conversations from templates.
Tool results are produced by *running the real tool functions*, so the
training data is always consistent with what the application returns later.

Four behaviours are taught:

1. calculate_price   "What is 20% off $150?"        -> tool call -> answer with numbers
2. get_blockchain_information  "Explain proof of stake" -> tool call -> answer with summary
3. get_courses       "Which courses do you offer?"  -> tool call -> answer listing courses
4. chained calls     "How much is Smart Contract Security with 25% off?"
                     -> get_courses -> calculate_price -> answer
plus direct answers (no tool) for the hand-written QA pairs and small talk.
"""

from __future__ import annotations

import json
import random
from pathlib import Path
from typing import Any

from ..chat_format import to_json
from ..tools.knowledge import BLOCKCHAIN_TOPICS, COURSES
from ..tools.registry import calculate_price, get_blockchain_information, get_courses

Conversation = list[dict[str, Any]]

# --------------------------------------------------------------- templates
PRICE_QUESTIONS = [
    "What is the price of a ${p} item with a {d}% discount?",
    "Calculate {d}% off {p} dollars.",
    "If something costs {p} and I get a {d} percent discount, how much do I pay?",
    "What is {d}% off ${p}?",
    "How much is ${p} after a {d}% discount?",
    "Apply a {d}% discount to {p}.",
    "I have a coupon for {d}% off. The price is {p}. What is the final price?",
    "Price {p}, discount {d}%. What do I pay?",
    "Can you calculate the price of {p} with {d}% off?",
    "A course costs ${p}. What is the price with a {d}% discount?",
    "What will I pay for {p} with a {d}% discount?",
    "Discount {p} by {d} percent.",
]

TOPIC_FORMS: dict[str, list[str]] = {
    "blockchain": ["blockchain", "a blockchain", "blockchains"],
    "bitcoin": ["Bitcoin", "bitcoin"],
    "ethereum": ["Ethereum", "ethereum"],
    "smart contract": ["smart contracts", "a smart contract", "smart contract"],
    "solidity": ["Solidity", "solidity"],
    "gas": ["gas", "gas fees"],
    "evm": ["EVM", "the Ethereum Virtual Machine"],
    "consensus": ["consensus"],
    "proof of work": ["proof of work", "PoW"],
    "proof of stake": ["proof of stake", "PoS"],
    "defi": ["DeFi", "decentralized finance"],
    "nft": ["NFTs", "an NFT", "NFT"],
    "erc20": ["ERC-20", "ERC20"],
    "layer 2": ["layer 2", "layer 2 networks", "L2"],
    "wallet": ["a wallet", "wallets", "crypto wallets"],
    "hardhat": ["Hardhat", "hardhat"],
    "oracle": ["oracles", "an oracle", "blockchain oracles"],
    "dao": ["a DAO", "DAOs", "DAO"],
}

INFO_QUESTIONS = [
    "What is {t}?",
    "Explain {t}.",
    "Tell me about {t}.",
    "Can you explain {t}?",
    "Look up {t}.",
    "What do you know about {t}?",
    "Give me information about {t}.",
    "I want to learn about {t}.",
    "Describe {t}.",
    "Search for {t}.",
]

UNKNOWN_TOPICS = [
    "Kubernetes", "Docker", "Python", "React", "quantum computing", "machine learning",
    "cooking", "football", "Linux", "Java", "Mars", "photosynthesis", "jazz", "the stock market",
    "volcanoes", "chess", "GraphQL", "Rust", "weather", "gardening",
]

COURSE_QUESTIONS = [
    "What courses do you offer?",
    "Which courses are available?",
    "Show me your courses.",
    "List the courses.",
    "What can I study here?",
    "Do you have any blockchain courses?",
    "What courses can I take?",
    "Give me the course list.",
    "Which classes do you teach?",
    "What are the available courses and prices?",
]

CHAIN_QUESTIONS = [
    "How much does {c} cost with a {d}% discount?",
    "What is the price of {c} with {d}% off?",
    "I have a {d}% coupon. How much is {c}?",
    "Calculate the price of the {c} course with a {d}% discount.",
    "What would I pay for {c} after a {d}% discount?",
]

QA_PARAPHRASES = [
    "{q}",
    "{ql}",
    "Can you tell me: {q}",
    "Quick question: {q}",
    "{q} Please explain.",
    "I have a question. {q}",
    "Hey, {ql}",
    "Please answer this: {q}",
    "{qn}",
    "I am learning Solidity. {q}",
]

GREETINGS = ["Hello", "Hi", "Hey", "Hello!", "Hi there", "Good morning", "hello", "hey there", "Hi!", "Greetings"]
GREETING_REPLY = (
    "Hello! I am MiniLLM, a small language model trained from scratch. "
    "Ask me about blockchain development, our courses or course prices."
)


# --------------------------------------------------------------- helpers
def _num(rng: random.Random) -> int | float:
    """A price: usually an integer, sometimes with cents."""
    r = rng.random()
    if r < 0.55:
        return rng.randint(5, 999)
    if r < 0.85:
        return rng.randint(100, 5000)
    return round(rng.randint(5, 999) + rng.choice([0.99, 0.5, 0.25, 0.49, 0.95]), 2)


def _fmt(v: Any) -> str:
    """Numbers are written exactly as they appear in the tool JSON."""
    return to_json(v)


def price_answer(r: dict[str, Any]) -> str:
    return (
        f"With a {_fmt(r['discount_percent'])}% discount the price drops from "
        f"{_fmt(r['original_price'])} to {_fmt(r['final_price'])}. You save {_fmt(r['savings'])}."
    )


def info_answer(r: dict[str, Any], asked: str) -> str:
    if "error" in r:
        return f"Sorry, I could not find information about {asked}. Try a blockchain topic such as Ethereum, gas or proof of stake."
    return f"Here is what I found about {r['topic']}: {r['summary']}"


def courses_answer(r: dict[str, Any]) -> str:
    items = [f"{c['title']} ({c['level']}, ${c['price']})" for c in r["courses"]]
    listing = ", ".join(items[:-1]) + " and " + items[-1]
    return f"We offer {len(items)} courses: {listing}."


def chain_answer(title: str, r: dict[str, Any]) -> str:
    return (
        f"{title} normally costs {_fmt(r['original_price'])}. With a {_fmt(r['discount_percent'])}% "
        f"discount you pay {_fmt(r['final_price'])} and save {_fmt(r['savings'])}."
    )


def _tool_turns(name: str, args: dict[str, Any], result: dict[str, Any]) -> Conversation:
    return [
        {"role": "assistant", "tool_call": {"name": name, "arguments": args}},
        {"role": "tool", "name": name, "content": result},
    ]


# --------------------------------------------------------------- generators
def gen_price(rng: random.Random) -> Conversation:
    p = _num(rng)
    d = rng.choice([5, 10, 15, 20, 25, 30, 35, 40, 50, 60, 70, 75, 80, 90, rng.randint(1, 95)])
    q = rng.choice(PRICE_QUESTIONS).format(p=_fmt(p), d=d)
    args = {"price": p, "discount": d}
    r = calculate_price(**args)
    return [{"role": "user", "content": q}, *_tool_turns("calculate_price", args, r),
            {"role": "assistant", "content": price_answer(r)}]


def gen_info(rng: random.Random) -> Conversation:
    key = rng.choice(list(BLOCKCHAIN_TOPICS))
    form = rng.choice(TOPIC_FORMS[key])
    q = rng.choice(INFO_QUESTIONS).format(t=form)
    # the model passes the topic as the user wrote it (without a leading article);
    # the tool itself normalises spelling.
    topic_arg = form.split(" ", 1)[1] if form.split(" ", 1)[0] in {"a", "an", "the"} else form
    r = get_blockchain_information(topic_arg)
    return [{"role": "user", "content": q}, *_tool_turns("get_blockchain_information", {"topic": topic_arg}, r),
            {"role": "assistant", "content": info_answer(r, topic_arg)}]


def gen_unknown(rng: random.Random) -> Conversation:
    t = rng.choice(UNKNOWN_TOPICS)
    q = rng.choice(INFO_QUESTIONS).format(t=t)
    r = get_blockchain_information(t)
    return [{"role": "user", "content": q}, *_tool_turns("get_blockchain_information", {"topic": t}, r),
            {"role": "assistant", "content": info_answer(r, t)}]


def gen_courses(rng: random.Random) -> Conversation:
    r = get_courses()
    return [{"role": "user", "content": rng.choice(COURSE_QUESTIONS)}, *_tool_turns("get_courses", {}, r),
            {"role": "assistant", "content": courses_answer(r)}]


def gen_chain(rng: random.Random) -> Conversation:
    course = rng.choice(COURSES)
    d = rng.choice([10, 15, 20, 25, 30, 40, 50, rng.randint(1, 90)])
    q = rng.choice(CHAIN_QUESTIONS).format(c=course["title"], d=d)
    r1 = get_courses()
    args = {"price": course["price"], "discount": d}
    r2 = calculate_price(**args)
    return [{"role": "user", "content": q}, *_tool_turns("get_courses", {}, r1),
            *_tool_turns("calculate_price", args, r2),
            {"role": "assistant", "content": chain_answer(course["title"], r2)}]


def gen_qa(rng: random.Random, qa_pairs: list[tuple[str, str]], n_per_pair: int) -> list[Conversation]:
    out = []
    for q, a in qa_pairs:
        for _ in range(n_per_pair):
            tpl = rng.choice(QA_PARAPHRASES)
            text = tpl.format(q=q, ql=q[0].lower() + q[1:], qn=q.rstrip("?"))
            out.append([{"role": "user", "content": text}, {"role": "assistant", "content": a}])
    return out


def load_qa_pairs(path: Path) -> list[tuple[str, str]]:
    pairs = []
    if path.exists():
        for line in path.read_text().splitlines():
            if line.strip():
                row = json.loads(line)
                pairs.append((row["question"], row["answer"]))
    return pairs


def generate_all(cfg, project_root: Path) -> dict[str, int]:
    """Write data/generated/{tool_calls,qa_augmented}.jsonl and return counts."""
    s = cfg.synthetic
    rng = random.Random(s.seed)
    out_dir = cfg.paths.resolve("generated_dir")
    out_dir.mkdir(parents=True, exist_ok=True)

    tool_convs: list[Conversation] = []
    tool_convs += [gen_price(rng) for _ in range(s.price_examples)]
    tool_convs += [gen_info(rng) for _ in range(s.info_examples)]
    tool_convs += [gen_courses(rng) for _ in range(s.course_examples)]
    tool_convs += [gen_chain(rng) for _ in range(s.chain_examples)]
    tool_convs += [gen_unknown(rng) for _ in range(s.unknown_topic_examples)]

    qa_pairs = load_qa_pairs(project_root / "data" / "raw" / "blockchain_qa.jsonl")
    qa_convs = gen_qa(rng, qa_pairs, s.qa_paraphrases)
    qa_convs += [[{"role": "user", "content": g}, {"role": "assistant", "content": GREETING_REPLY}]
                 for g in GREETINGS for _ in range(s.smalltalk_repeats // 3 + 1)]

    # A few two-turn conversations teach the model that earlier turns are just context.
    multi = []
    for _ in range(len(qa_convs) // 10):
        a, b = rng.choice(qa_convs), rng.choice(qa_convs + tool_convs[: s.price_examples])
        multi.append(a + b)
    qa_convs += multi

    rng.shuffle(tool_convs)
    rng.shuffle(qa_convs)
    for name, convs in (("tool_calls.jsonl", tool_convs), ("qa_augmented.jsonl", qa_convs)):
        with open(out_dir / name, "w") as f:
            for c in convs:
                f.write(json.dumps({"messages": c}) + "\n")
    return {"tool_calls": len(tool_convs), "qa_augmented": len(qa_convs)}
