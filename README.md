# Retail Multi-Agent System — Method 1

A Python-based multi-agent system that simulates a digital workforce for a retail store selling cosmetics, hygiene products, and food.

The system uses specialized AI agents, a central manager, SQLite, and FastAPI to handle customer requests and internal retail operations.

## Project Overview

This project implements the **AI Workforce** architecture: each agent acts as a separate digital employee with a clearly defined responsibility.

The Manager Agent identifies the required employee agents, executes them, and combines their responses into a unified result.

## Specialized Agents

| Agent | Responsibility |
|---|---|
| Sales Agent | Product search, product information, prices, and availability |
| Support Agent | Order information, customer verification, and shipment tracking |
| Marketing Agent | Retail product and marketing data reports |
| Inventory Agent | Inventory reports, low-stock products, and out-of-stock products |
| Manager Agent | Request classification, agent coordination, and response aggregation |

## Architecture

```text
Customer
   |
   v
FastAPI
   |
   v
Manager Agent
   |
   +------ Sales Agent
   |
   +------ Support Agent
   |
   +------ Marketing Agent
   |
   +------ Inventory Agent
   |
   v
Unified Response
```

Agents are implemented as independent Python modules and coordinated through a shared execution interface.

## Technology Stack

- Python 3.10
- Ollama
- Qwen 2.5 3B
- FastAPI
- Uvicorn
- SQLite
- Pytest

## Project Structure

```text
Retail_Multi_Agent_Method_1/
│
├── agents/
│   ├── sales_agent.py
│   ├── support_agent.py
│   ├── marketing_agent.py
│   ├── inventory_agent.py
│   └── manager_agent.py
│
├── api/
│   ├── __init__.py
│   └── main.py
│
├── core/
│   ├── llm_client.py
│   ├── agent_response.py
│   └── agent_adapter.py
│
├── tools/
│   ├── database.py
│   └── order_tools.py
│
├── config/
│   └── settings.py
│
├── data/
│   └── retail.db
│
├── tests/
│
├── .env
├── README.md
└── requirements.txt
```

## Main Features

- Independent specialized agents.
- Centralized multi-agent coordination.
- Automatic detection of one or multiple required agents.
- Sequential execution and response aggregation.
- Standardized agent responses.
- Input validation and error handling.
- SQLite-based product and order management.
- Product search and detailed product information.
- Order creation and order detail retrieval.
- Shipment tracking using locally stored shipment data.
- Inventory and stock reporting.
- REST API built with FastAPI.
- Interactive API documentation through Swagger UI.

## API

Start the API server:

```powershell
python -m uvicorn api.main:app --host 127.0.0.1 --port 8000
```

API base URL:

```text
http://127.0.0.1:8000
```

Swagger documentation:

```text
http://127.0.0.1:8000/docs
```

Health check:

```text
GET /health
```

Customer chat:

```text
POST /chat
```

Example request:

```json
{
  "message": "Check cosmetic product inventory and introduce the available products."
}
```

The Manager Agent identifies the relevant agents and combines their results.

## Database

The SQLite database contains four main tables:

- `products`
- `orders`
- `order_items`
- `shipments`

Product information and order operations are handled through database tools.

## Testing

Run the complete test suite:

```powershell
python -m pytest tests/ -v
```

**Latest recorded test result:** 81 tests passed.

## Design Principles

- Each agent has a distinct business responsibility.
- Agents are developed independently.
- The Manager coordinates execution.
- Database-backed business information is preferred over generated assumptions.
- Responses follow a standardized structure.
- The architecture supports adding more specialized agents.

## Project Scope

This is **Method 1: Python-based AI Workforce**.

It focuses on building and coordinating independent employee agents from scratch.

Future development methods, including workflow automation with n8n and advanced orchestration with LangGraph, are separate projects.

## Status

Core multi-agent functionality, agent coordination, database operations, automated tests, and FastAPI integration have been implemented and tested.