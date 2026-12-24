# StockAlert Shop Inventory

A React app for authenticating with the OpenHero API and managing shops, stock, categories, transactions, and shop users.

Role values are displayed as Admin (`0`) and User (`1`). New registrations default to User.

## Run locally

```sh
npm install
npm run dev
```

In development, Vite proxies `/api/v1` to the OpenHero API. In production, requests go directly to `https://openheroapi-hxg8augpb6gjfqb7.westus3-01.azurewebsites.net/api/v1` by default, rather than the frontend's origin. To use another API, set `VITE_API_BASE_URL` to its `/api/v1` URL at build time. When the frontend and API are hosted separately, configure the API's CORS policy to allow the frontend origin.

Create a production build with `npm run build`.

The Swagger document does not define response schemas for most endpoints. The UI accepts common list wrappers and reports an error for an unexpected response shape rather than silently substituting demo data.
