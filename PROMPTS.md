# PantryPal: AI Use Log (Assignment 4)

Group: Muhammad Anas (026, group leader) and Muhammad Hussnain (015)

## How we used AI

Assignment 4 allows AI-generated code as long as we understand all of it and can explain it. We used an AI assistant for planning, for writing most of the code, and for reviewing it. We decided what to build, chose the technologies, ran the project ourselves and deployed it.


## 1. Requirements and planning

**Asked:** Compare the Assignment 3 project with the Assignment 4 brief, list which features to keep for continuity, and separate required features from optional extras.

**We decided:**
- Keep the recipe website and the two individual validation forms from Assignment 3.
- Leave out the optional Weekly Meal Planner and Grocery Budget Calculator.
- Use Gemini as the AI. Use Node.js with Express, Mongoose and dotenv, because they are covered in chapters 13 and 14.6 of our course book.
- Use Pantry Match, the AI feature we designed in Assignment 1, as the AI agent.

**Checked:** We read the plan against the brief and asked what each term meant (for example, what a MongoDB collection is) before approving it. 

## 2. Website and frontend

**Asked:** Build PantryPal with HTML, CSS and plain JavaScript, with no frontend framework.

**Features:** Home page, recipe library with search, filters and sorting, recipe detail pages with ingredient checklists, responsive navigation, light and dark themes, and a Student Forms page linking to the two validation forms.

**We decided:** Keep the Assignment 3 structure and look, and avoid a framework so every line stays explainable in the viva.

**Checked:** We opened every page on desktop and on a phone-sized window.

## 3. Backend and database

**Asked:** Move the data handling to a Node.js and Express backend connected to MongoDB Atlas through Mongoose.

**Features:** Models for recipes, saved recipes, contact messages and chats. A script that seeds the first recipes. API routes for the frontend.

**We decided:** Four collections (`recipes`, `saved`, `messages`, `chats`), and no user accounts, to keep the project small and the security simple.

**Checked:** We created our own Atlas cluster and database user, and confirmed that the recipes appear in Atlas after the first run.

## 4. Saved recipes

**Asked:** Store saved recipes in MongoDB, not only in the browser.

**Features:** Save and un-save from the home page, the recipe library and the recipe detail pages, linked to an anonymous browser visitor id.

**Checked:** We saved recipes, reloaded the page, and confirmed that they were still saved and that the documents exist in Atlas.

## 5. Gemini AI: Pantry Match

**Asked:** Add an AI cooking assistant that takes the ingredients a visitor has.

**Features:** The assistant uses our recipe collection and the visitor's maximum cooking time. It shows a written answer with matching recipe cards, and the visitor can ask follow-up questions.

**We decided:** Recipe cards displayed by the application are selected from our MongoDB recipe collection. Gemini can also provide general cooking suggestions in its written response. The Gemini key stays on the server in an environment variable.

**Checked:** We tried different ingredient lists and time limits, and a few follow-up questions. 

## 6. Conversation history

**Asked:** Save Pantry Match conversations in MongoDB and send the earlier turns to Gemini so it remembers the conversation.

**Features:** Messages tied to a visitor id and a conversation id. The last turns are loaded for each new question. Basic input validation and a rate limit protect the free Gemini quota.

**Checked:** We asked a follow-up that depends on the previous answer, and looked at the saved chat documents in Atlas.

## 7. Contact form

**Asked:** Connect the About page contact form to the backend.

**Features:** Checks on name, email and message in the browser and again on the server. Valid messages are stored in MongoDB. The page shows clear success and error messages.

**Checked:** We sent a valid message and an invalid one, and checked Atlas for the stored message. 

## 8. Validation forms from Assignment 3

**Asked:** Keep the two individual forms and link them from a Student Forms section.

**Forms:** Anas's Meal Request Form and Hussnain's Recipe Club Form, each with its own validation rules and error messages.

**We decided:** The forms keep their browser-side validation and do not store personal details in MongoDB.

**Checked:** Each of us tested our own form with empty, wrong and correct values.

## 9. Testing and debugging

**Asked:** Review the code for syntax problems, test the helper functions, and walk through the main workflows.

**Areas:** Recipe loading and display, Pantry Match suggestions, Gemini follow-ups, chat storage, the contact form and saved recipes.

**Checked:** We ran `npm test` and then used the site locally and on the live link.

## 10. Documentation and deployment

**Asked:** Write the README and help deploy through GitHub and Vercel.

**Work:**
- The README documents features, technology, API routes and collections.
- Only environment variable names are listed, never their values.
- The MongoDB Atlas and Gemini variables are set in Vercel.
- The GitHub repository is connected to Vercel, and the live site was tested.

**Live website:** https://pantrypal-assignment4.vercel.app

**GitHub repository:** https://github.com/Anas0851/PantryPal-Assignment4

## What we can explain in the viva

We split the files so each of us can walk through the other's code as well as our own.

- **Anas:** `server.js`, `routes/suggest.js`, `lib/prompt.js`, `lib/gemini.js`, `kitchen.js`
- **Hussnain:** the four models, `routes/recipes.js`, `routes/saved.js`, `routes/messages.js`, `recipes.js`

Both of us can explain: why the API key is only on the server, how the conversation history is loaded and sent to Gemini, what each collection stores, how a request travels from the page to Express to MongoDB and back, and how the Vercel deployment uses environment variables.