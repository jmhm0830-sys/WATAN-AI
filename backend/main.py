import os
import httpx
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="WATAN AI API", version="1.0.0")
origins = [x.strip() for x in os.getenv("APP_ORIGINS", "*").split(",") if x.strip()]
app.add_middleware(CORSMiddleware, allow_origins=origins, allow_credentials=False, allow_methods=["*"], allow_headers=["*"])

class ChatRequest(BaseModel):
    message: str
    history: list[dict] = []

@app.get("/health")
async def health():
    return {"status": "ok", "app": "WATAN AI"}

@app.post("/v1/chat")
async def chat(req: ChatRequest):
    key = os.getenv("AI_API_KEY")
    if not key:
        raise HTTPException(503, "AI service is not configured")
    base = os.getenv("AI_BASE_URL", "https://api.openai.com/v1").rstrip("/")
    model = os.getenv("AI_MODEL", "gpt-4o-mini")
    messages = [{"role": "system", "content": "أنت WATAN AI، مساعد ذكي مفيد. أجب باللغة التي يستخدمها الشخص وبأسلوب واضح."}]
    messages.extend(req.history[-20:])
    messages.append({"role": "user", "content": req.message})
    try:
        async with httpx.AsyncClient(timeout=90) as client:
            response = await client.post(f"{base}/chat/completions", headers={"Authorization": f"Bearer {key}"}, json={"model": model, "messages": messages})
            response.raise_for_status()
            data = response.json()
            return {"reply": data["choices"][0]["message"]["content"]}
    except httpx.HTTPError:
        raise HTTPException(502, "AI provider request failed")
