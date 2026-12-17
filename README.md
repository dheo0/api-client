# API Client

Postman 스타일의 가벼운 API 테스트 도구. OpenAPI(Swagger) 문서를 읽어 요청을 자동으로 추가합니다.

- **frontend**: Vue 3 + Vuetify (Vite)
- **server**: Node.js + Express (CORS 우회 프록시, OpenAPI 파서)

## 기능

- OpenAPI 3.x / Swagger 2.0 가져오기 (URL 또는 JSON/YAML 붙여넣기) → 요청 목록 자동 생성 (메서드, URL, Content-Type, 샘플 body)
- 파라미터별 직렬화는 스펙의 `style`/`explode`(OAS3), `collectionFormat`(Swagger 2)을 따름 — 배열 `a=1&a=2` / `a=1,2` / `a=1|2`, 객체 `d[s]=OPEN`(deepObject) / `e=s,OPEN`, `content: application/json` 파라미터는 JSON 문자열
- Query Parameters는 Params 탭에 JSON 객체로 입력 (`{"status": "available", "tags": ["a", "b"]}` → `?status=available&tags=a&tags=b`, 빈 값은 제외)
- 요청 전송 (메서드/URL/헤더/body) 및 응답 확인 (상태, 소요 시간, 헤더, JSON 포맷팅)
- 컬렉션 저장, 요청 히스토리 (최근 100건, 요청과 응답 복원)
- 데이터는 브라우저 localStorage에 저장

## 실행

Node 18+ 필요.

```bash
# 터미널 1: 서버 (127.0.0.1:8080)
cd server && npm install && npm start

# 터미널 2: 프론트 (http://localhost:5173, /api 는 8080으로 프록시)
cd frontend && npm install && npm run dev
```

## API

| 엔드포인트 | 설명 |
|---|---|
| `POST /api/import` `{ source }` | OpenAPI URL 또는 원문 → `[{ name, method, url, headers, body, query }]` |
| `POST /api/send` `{ method, url, headers, body }` | 요청 대리 전송 → `{ status, headers, body, ms }` |

## 주의

- `/api/send`는 임의 URL로 요청을 보내므로 서버는 `127.0.0.1`에만 바인딩합니다. 외부에 그대로 배포하지 마세요 (SSRF 위험).
- 샘플 body 생성은 단순 버전입니다 (`oneOf`/`allOf` 미반영).
- 경로 파라미터(`{id}`)는 URL에 그대로 남으니 직접 수정해야 합니다.
