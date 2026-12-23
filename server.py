from fastapi import FastAPI, Form
from fastapi.responses import Response
from pydantic import BaseModel
from xml.sax.saxutils import escape
from agent import handle

app = FastAPI()
class Msg(BaseModel):
    message: str
    session_id: str = "x"

@app.post("/chat")
def chat(m: Msg): return handle(m.message)

@app.post("/whatsapp")  # Twilio WhatsApp webhook (needs your Twilio credentials + public URL, e.g. ngrok)
def whatsapp(Body: str = Form(...), From: str = Form("")):
    r = handle(Body)
    text = r["reply"] + ("\n(Escalated to a loan officer)" if r["escalated"] else "")
    return Response(f"<Response><Message>{escape(text)}</Message></Response>", media_type="application/xml")
