# WATAN AI

WATAN AI is an Arabic-first AI chat application starter for Android, with an iOS source track planned.

**Developer:** محمد جمعة  
**Version:** 1.0.0

## Current scope
- Android chat UI (Compose)
- FastAPI backend with an OpenAI-compatible chat endpoint
- GitHub Actions workflow to build a debug APK
- Render deployment configuration

## Build Android APK
Open the **Actions** tab and run **Build Android APK** (or push a change). Download the APK from the successful workflow run's Artifacts section.

## Backend
Deploy the `backend/` directory as a Docker web service. Set `AI_API_KEY` and optionally `AI_BASE_URL`, `AI_MODEL`. Never put provider API keys in the Android app or public repository.

This is an MVP starter, not a finished ChatGPT-equivalent product. Authentication, persistent chat history, image/audio input, billing, moderation, and production security still need implementation.
