# AI E-commerce Product Listing Generator

Four connected n8n workflows turn a seller's rough product notes, or a small CSV, into store-ready listings. AI extracts the attributes, and code re-reads the text for the price, old price, colours, sizes, weight, warranty and stock, so the numbers always come from the seller. AI then writes an SEO title, five bullets, a long description, a meta description, alt text and a Bangla version. A claim guard in code removes sentences such as "100% original", "pure", "best", "guaranteed" or "waterproof" when the seller never said them, and a 10-point SEO checklist scores every listing. Code builds variants with SKUs and the Shopify, WooCommerce and Facebook / Instagram catalog CSV files, and AI writes a launch post and a buyer FAQ. It runs behind its own web UI, an n8n form and a JSON API.

**Live web UI:** https://n8n.saizul.com/webhook/product-listing  
**n8n form version:** https://n8n.saizul.com/form/demo-product-listing  
**Case study:** https://saizul.com/project/?id=ai-product-listing

![Listing card from a Banglish note: price and 19% discount, SEO score 100, English copy and the search result preview](screenshots/ui-result.webp)

> **Note:** This public demo runs on free AI models (Groq gpt-oss and OpenRouter free models), so accuracy is limited. With paid, better models the output is much better.
>
> **নোট:** এই ডেমোতে ফ্রি AI মডেল ব্যবহার করা হয়েছে, তাই নির্ভুলতা সীমিত। পেইড ও উন্নত মডেল ব্যবহার করলে আউটপুট অনেক ভালো হবে।

## The problem

Small online shops in Bangladesh sell on Facebook, Shopify and WooCommerce, and add new products every week. The product information arrives as a rough note in Banglish or Bangla, with prices like "1450 tk, ager dam 1800". Writing a good title, description and Bangla copy for each product takes time, variants and SKUs are typed by hand, and copy written by AI tools often adds claims the seller cannot prove, such as "100% original" or "waterproof", which hurts trust and can break marketplace and ad rules.

## Architecture

```mermaid
flowchart LR
  S0["Product notes in<br/><small>text · Banglish · Bangla · CSV</small>"]
  S1["Mask + rate limit<br/><small>phone/email/link hidden from AI</small>"]
  S2["SW1 · Extract attributes<br/><small>AI · any language</small>"]
  S3["Normalise + validate<br/><small>price · colours · sizes · grams · required fields</small>"]
  S4["SW2 · Listing copy<br/><small>AI · EN + BN · SEO</small>"]
  S5["Claim guard + SEO score<br/><small>code · 10 checks</small>"]
  S6["SW3 · Variants + CSV<br/><small>Shopify · WooCommerce · Facebook</small>"]
  S7["Launch post + FAQ<br/><small>AI · price added by code</small>"]
  S8["Listing cards<br/><small>web UI · JSON · form</small>"]
  S0 --> S1
  S1 --> S2
  S2 --> S3
  S3 --> S4
  S4 --> S5
  S5 --> S6
  S6 --> S7
  S7 --> S8
  classDef ai fill:#eef0ff,stroke:#5e5ce6
  class S2 ai
  class S4 ai
  class S7 ai
```

| Entry point | URL | Returns |
|---|---|---|
| Custom web UI | `GET /webhook/product-listing` | HTML page (`ui/index.html`), served by a Respond to Webhook node |
| JSON API | `POST /webhook/product-listing-api` | JSON used by the web UI (CORS enabled, errors returned as `{ok:false,error}`) |
| n8n form | `/form/demo-product-listing` | Server-rendered result page (separate small workflow that calls the main one) |

### Example API call

```bash
curl -s -X POST https://n8n.saizul.com/webhook/product-listing-api -H 'Content-Type: application/json' \
  -d '{"products":"Premium cotton panjabi. Colour: white, blue. Size: M, L, XL. Price 1450 tk, old price 1800 tk. Stock 60","store":"Demo Store (fictional)","prefix":"DS"}'
```

## Workflows (5)

| File | Workflow | What it does |
|---|---|---|
| `workflows/sub1-attributes.json` | CS-PL · Product listing · 1 Attributes (AI extract + code normalise) | A fast free model extracts the name, Bangla name, category, type, brand, material, colours, sizes, price, old price, weight, dimensions, specs, warranty, stock, origin and keywords. Code then re-reads the text and wins over the AI: prices from tk, taka, ৳, টাকা, dam and CSV columns, Bangla and Banglish colour names (lal, nil, sada, লাল), ordered sizes and shoe ranges, gm, kg, গ্রাম, ml and litre converted to grams. Specs whose numbers are not in the text are dropped. Required fields per category give a readiness score, and code builds the SKU and the colour x size variants. |
| `workflows/sub2-seo-copy.json` | CS-PL · Product listing · 2 SEO copy EN + BN (AI) + checks (code) | The free LLM writes, only from the normalised facts, a focus keyword, an English SEO title, a Bangla title, 5 bullets, 3 Bangla bullets, an English and a Bangla description, a meta description, tags and alt text for every colour. Code removes sentences with unverifiable claims or numbers that are not in the seller's text and lists them, trims titles and meta descriptions to search-result limits and scores each listing out of 100 with a 10-point SEO checklist. |
| `workflows/sub3-export.json` | CS-PL · Product listing · 3 Store CSV exports (code) + launch posts and FAQ (AI) | Code builds a Shopify product CSV (drafts with variants, SKUs, compare-at prices, SEO fields and alt text), a WooCommerce CSV (variable product plus variations, or a simple product) and a Facebook / Instagram catalog CSV. The free LLM writes a launch caption in English and Bangla, hashtags and a 3-question buyer FAQ. Code adds the price to the caption if it is missing and replaces FAQ answers that are not backed by the product facts. |
| `workflows/main.json` | CASE · AI E-commerce Product Listing Generator (public demo · main) | Serves the custom web UI (GET) and its JSON API (POST) from one workflow, and is also called by the form entry workflow. Converts Bangla digits, masks phone numbers, emails and links before any AI call, detects a pasted CSV or splits products on blank lines (up to 3 per run), applies an hourly and daily rate limit, calls the three sub-workflows and reports any failed step as a friendly error. |
| `workflows/form-entry.json` | CS-PL · Product listing · Form entry (public n8n form) | A small public n8n form workflow that sends the product notes to the main workflow and shows the result page. It is separate because n8n does not allow a Form Trigger and Respond to Webhook nodes in one workflow. |

## What code decides (not the AI)

| Step | Rule in code |
|---|---|
| Price | Re-read from the text (tk, taka, ৳, টাকা, dam, ager dam, CSV column); the lower of two prices is the selling price when discount words are present |
| Colours | Bangla and Banglish names (lal, kalo, nil, sada, লাল, সাদা) mapped to standard colour names |
| Sizes | XS to 4XL ordered, 2XL to XXL, shoe ranges like 38-44 expanded, free size detected |
| Weight and volume | gm, kg, গ্রাম, ml, litre converted to grams for the store files |
| Specs | A spec is dropped when its number is not in the seller's text |
| Required fields | Fashion: price, colour, size, fabric · Electronics: price, 2 specs, warranty · Grocery: price, weight, origin · Beauty: price, volume, usage · Home: price, material, dimensions |
| SKUs and variants | PREFIX-CATEGORY-INITIALS + colour + size, one variant per colour x size, stock split across variants |
| Claim guard | Sentences with 100% original, authentic, pure, best, guaranteed, free delivery, waterproof, health claims or numbers not in the text are removed and listed |
| SEO checklist | Title 45-65 chars 15 · keyword in title 15 · meta 130-160 chars 15 · keyword in meta 10 · description 100+ words 10 · density 0.5-2.5% 10 · 5 bullets 10 · alt text per colour 5 · no claims left 5 · required fields 5 |
| Store files | Shopify product CSV, WooCommerce variable product + variations CSV, Facebook / Instagram catalog CSV |

### Workflow canvases

**Main n8n workflow: web UI and JSON API entry points, rate limit, masking, CSV detection, three sub-workflows and error reporting**

![Main n8n workflow: web UI and JSON API entry points, rate limit, masking, CSV detection, three sub-workflows and error reporting](screenshots/wf-main.webp)

**Sub-workflow 1: AI attribute extraction, code normalises price, colours, sizes and units, validates required fields and builds SKUs**

![Sub-workflow 1: AI attribute extraction, code normalises price, colours, sizes and units, validates required fields and builds SKUs](screenshots/wf-sub1-attributes.webp)

**Sub-workflow 2: English and Bangla SEO copy from a free LLM, claim guard and SEO checklist in code**

![Sub-workflow 2: English and Bangla SEO copy from a free LLM, claim guard and SEO checklist in code](screenshots/wf-sub2-seo-copy.webp)

**Sub-workflow 3: Shopify, WooCommerce and Facebook catalog CSV in code, launch post and FAQ from a free LLM**

![Sub-workflow 3: Shopify, WooCommerce and Facebook catalog CSV in code, launch post and FAQ from a free LLM](screenshots/wf-sub3-export.webp)

**Form entry workflow: public n8n form that calls the main pipeline**

![Form entry workflow: public n8n form that calls the main pipeline](screenshots/wf-form.webp)

### More screenshots

**10-point SEO checklist, attributes normalised by code, catalog readiness and alt text for every colour**

![10-point SEO checklist, attributes normalised by code, catalog readiness and alt text for every colour](screenshots/ui-seo-checklist.webp)

**12 variants with SKUs built by code, launch post for Facebook and Instagram in English and Bangla, buyer FAQ**

![12 variants with SKUs built by code, launch post for Facebook and Instagram in English and Bangla, buyer FAQ](screenshots/ui-variants-launch.webp)

**Claim guard: "pure" and "authentic" removed from the AI copy for a Bangla honey listing, 500 গ্রাম parsed to 500 g by code**

![Claim guard: "pure" and "authentic" removed from the AI copy for a Bangla honey listing, 500 গ্রাম parsed to 500 g by code](screenshots/ui-claim-guard.webp)

**Bangla copy tab: Bangla title, bullets and description for a product written in Bangla**

![Bangla copy tab: Bangla title, bullets and description for a product written in Bangla](screenshots/ui-bangla-copy.webp)

**CSV input: 3 products read from CSV columns, 15 variants, average SEO score and claims removed**

![CSV input: 3 products read from CSV columns, 15 variants, average SEO score and claims removed](screenshots/ui-csv-batch.webp)

**Store import files built by code: Shopify, WooCommerce and Facebook catalog CSV with previews**

![Store import files built by code: Shopify, WooCommerce and Facebook catalog CSV with previews](screenshots/ui-store-files.webp)

**Custom web UI served by the n8n workflow itself, with Banglish, English, Bangla and CSV samples**

![Custom web UI served by the n8n workflow itself, with Banglish, English, Bangla and CSV samples](screenshots/ui-input.webp)

## Try the demo

1. Open the listing generator and pick a sample: Banglish panjabi, English earbuds, Bangla honey or a 3-product CSV (or write your own fictional product).
2. Press Generate listings. The four workflows usually finish in 5 to 30 seconds on free models.
3. Read each listing card: price and discount, SEO score, English and Bangla copy, the search preview, the SEO checklist, the attributes table, the claim guard and the variants with SKUs.
4. Copy a listing or the launch post, or preview the Shopify, WooCommerce and Facebook catalog files.

## What it changes

- A product goes from a rough note to a complete listing in seconds, in English and Bangla
- Prices, sizes, colours and stock always come from the seller's text, checked by code
- Unverifiable claims are removed before they reach the store, and every removal is listed
- Variants, SKUs and three store import files are built without typing
- In production: products from a Google Sheet, Telegram or a supplier email; drafts created with the Shopify, WooCommerce and Facebook Graph API catalog nodes; photos from Google Drive

## Run it on your own n8n

1. Create two credentials in n8n: **Groq** (free key from console.groq.com) and **OpenRouter** (free key from openrouter.ai). Only free models are used: Groq `openai/gpt-oss-120b` and `openai/gpt-oss-20b`, with OpenRouter `:free` NVIDIA Nemotron as the automatic fallback.
2. Import the JSON files from `workflows/` in this order:
   - `workflows/sub1-attributes.json` — CS-PL · Product listing · 1 Attributes (AI extract + code normalise)
   - `workflows/sub2-seo-copy.json` — CS-PL · Product listing · 2 SEO copy EN + BN (AI) + checks (code)
   - `workflows/sub3-export.json` — CS-PL · Product listing · 3 Store CSV exports (code) + launch posts and FAQ (AI)
   - `workflows/main.json` — CASE · AI E-commerce Product Listing Generator (public demo · main)
   - `workflows/form-entry.json` — CS-PL · Product listing · Form entry (public n8n form)
3. Open every HTTP Request node and select your Groq or OpenRouter credential (the files contain placeholders, never keys).
4. In the main workflow point each *Execute Workflow* node to the imported sub-workflow, and in the form entry point it to the main workflow (n8n gives imported workflows new ids).
5. In the *Serve the web UI* node change the `API` constant inside the HTML to your own `/webhook/product-listing-api` address (or regenerate from `generator/`).
6. Publish the sub-workflows, then the main workflow and the form entry, and open `https://YOUR-N8N/webhook/product-listing`.

To change the claim list, colour names, required fields or CSV columns, edit `generator/projects_f.py` and rebuild with `SZ_OUT=out python3 projects_f.py`. To publish directly, replace the CSV step with the Shopify or WooCommerce node (create the product as a draft) and the Facebook Graph API catalog batch endpoint.

Every public entry point has an hourly and daily rate limit, validates its input and masks phone numbers, emails and links before any AI call. All products, brands, stores and prices in the samples are fictional.

## FAQ

**Can it write product descriptions in Bangla?**  
Yes. Every listing has an English version and a Bangla version (title, bullets and description), and the input can be English, Bangla script or Banglish. The launch post is written in both languages.

**Does the AI decide the price, sizes or stock?**  
No. Code re-reads the seller's text for the price, old price, colours, sizes, weight, warranty and stock, and wins over the AI. A spec whose number is not in the text is dropped, and the variants and SKUs are built by code.

**How does the claim guard work?**  
After the AI writes the copy, code checks every sentence. Claims such as 100% original, authentic, pure, best, guaranteed, free delivery, waterproof or health benefits, and numbers that are not in the seller's text, are removed unless the seller wrote the same words. Every removal is listed on the card.

**Which store files does it make?**  
A Shopify product CSV with drafts, variants, SKUs and SEO fields, a WooCommerce CSV with a variable product and its variations, and a Facebook / Instagram catalog CSV for Meta Commerce Manager. Image links use a placeholder domain that you replace with your own photo links.

**How is the SEO score calculated?**  
By 10 checks in code: title length 45-65 characters, focus keyword in the title, meta description 130-160 characters, keyword in the meta description, description of 100+ words, keyword density 0.5-2.5%, 5 bullets, alt text for every colour, no claims left and required fields present. Each check has fixed points that add up to 100.

**Can it publish to my store directly?**  
Yes. The production version creates the products as drafts with the Shopify or WooCommerce node and sends items to the Facebook catalog through the Graph API, so a person reviews them before they go live. The demo only builds the files.

## Built by

Saizul Amin — AI agent and automation developer, Dhaka, Bangladesh. Want this connected to your real systems? https://saizul.com/ai-automation-services/ · https://saizul.com/contact/

More live demos: https://saizul.com/ai-automation-projects/

License: MIT
