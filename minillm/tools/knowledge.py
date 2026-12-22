"""
Static data used by the sample tools.

In a real product these would come from a database or an API. Keeping them
here makes the project fully offline and deterministic.
"""

COURSES = [
    {"id": "sol-101", "title": "Solidity Fundamentals", "level": "beginner", "price": 99},
    {"id": "dapp-201", "title": "Building dApps with Web3.js", "level": "intermediate", "price": 149},
    {"id": "sec-301", "title": "Smart Contract Security", "level": "advanced", "price": 199},
    {"id": "defi-401", "title": "DeFi Protocol Engineering", "level": "advanced", "price": 249},
]

# topic -> one-sentence summary. Short on purpose: a 5M-parameter model has
# to reproduce these after reading the tool result.
BLOCKCHAIN_TOPICS = {
    "blockchain": "A blockchain is a shared ledger where blocks of transactions are linked by cryptographic hashes, so past records cannot be changed silently.",
    "bitcoin": "Bitcoin is the first cryptocurrency, launched in 2009, and it uses proof of work to secure a public ledger of payments.",
    "ethereum": "Ethereum is a programmable blockchain that runs smart contracts on the Ethereum Virtual Machine and uses ether to pay for gas.",
    "smart contract": "A smart contract is a program stored on a blockchain that runs exactly as written when a transaction calls it.",
    "solidity": "Solidity is a statically typed language for writing smart contracts that compile to EVM bytecode.",
    "gas": "Gas measures the computation a transaction uses, and users pay gas fees so validators include their transactions.",
    "evm": "The Ethereum Virtual Machine is the sandboxed runtime that executes smart contract bytecode on every Ethereum node.",
    "consensus": "Consensus is the process nodes use to agree on a single valid history of the blockchain.",
    "proof of work": "Proof of work secures a blockchain by making miners spend computing power to find a valid block hash.",
    "proof of stake": "Proof of stake secures a blockchain by letting validators lock up coins as collateral that can be slashed for cheating.",
    "defi": "DeFi, or decentralized finance, offers lending, trading and saving through smart contracts instead of banks.",
    "nft": "An NFT is a non-fungible token that represents ownership of a unique digital item, usually following the ERC-721 standard.",
    "erc20": "ERC-20 is the standard interface for fungible tokens on Ethereum, with functions like transfer, approve and balanceOf.",
    "layer 2": "A layer 2 network processes transactions off the main chain and posts compressed results back to it to cut fees.",
    "wallet": "A wallet stores the private keys that let a user sign transactions and prove ownership of their address.",
    "hardhat": "Hardhat is a development environment for compiling, testing and deploying Ethereum smart contracts.",
    "oracle": "An oracle is a service that brings off-chain data, such as prices, onto the blockchain for smart contracts to use.",
    "dao": "A DAO is a decentralized autonomous organization whose rules and treasury are controlled by smart contracts and token votes.",
}

# Alternative spellings the tool accepts (normalised to lowercase first).
TOPIC_ALIASES = {
    "smart contracts": "smart contract",
    "erc-20": "erc20",
    "erc 20": "erc20",
    "nfts": "nft",
    "pow": "proof of work",
    "pos": "proof of stake",
    "layer2": "layer 2",
    "l2": "layer 2",
    "ethereum virtual machine": "evm",
    "decentralized finance": "defi",
    "oracles": "oracle",
    "wallets": "wallet",
    "daos": "dao",
    "gas fees": "gas",
    "blockchains": "blockchain",
}
