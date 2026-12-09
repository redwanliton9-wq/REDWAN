# REDTEXT Server Hosting & Android Deployment Guide
*Organised by SAS*

## 1. Quick Production Build & Start (Node.js 22+)
```bash
npm install
npm run build
NODE_ENV=production PORT=3000 npm start
```

Verify the server is healthy:
```bash
curl http://localhost:3000/api/health
```

## 2. Docker Deployment
```bash
docker build -t redtext-app .
docker run -d --name redtext -p 3000:3000 --restart unless-stopped redtext-app
```

## 3. HTTPS & WebSocket Reverse Proxy (Required for Android Microphone)
Android Chrome & WebAPK PWAs **require HTTPS** for Microphone (`getUserMedia`), Camera, and Service Worker installation. Put Nginx or Caddy in front of port `3000` with WebSocket upgrade headers enabled:

```nginx
server {
    listen 443 ssl http2;
    server_name chat.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 86400;
    }
}
```

## 4. Optional TURN Server for Strict 4G/5G Mobile NATs
Set `TURN_URL`, `TURN_USERNAME`, and `TURN_CREDENTIAL` in `.env` so Android devices behind carrier-grade NAT connect reliably via `/api/rtc-config`.
