# ------------------------------------------------- 
# Dockerfile - Ollama + Node (CPU-only) + your server 
# ------------------------------------------------- 
FROM node:20-alpine AS base 
 
# ---- system dependencies required by Ollama ---- 
RUN apk add --no-cache curl ca-certificates gnupg libstdc++ 
 
# ---- install Ollama (Linux x86_64) ---- 
RUN curl -fsSL https://ollama.com/install.sh | sh 
 
# ---- pull the model at build time (change if you want another) ---- 
ARG OLLAMA_MODEL=phi3:mini 
RUN ollama pull ${OLLAMA_MODEL} 
 
# ---- copy Node app ---- 
WORKDIR /app 
COPY package*.json ./ 
RUN npm ci --omit=dev 
COPY . . 
 
# expose ports: 11434 for Ollama internal API, 3000 for public Express API 
EXPOSE 11434 3000 
 
# start Ollama in background then launch the Node server 
CMD ["sh", "-c", "ollama serve & npm start"] 
