# StockAlert Shop Inventory

A React app for authenticating with the OpenHero API and managing shops, stock, categories, transactions, and shop users.

Role values are displayed as Admin (`0`) and User (`1`). New registrations default to User.

## Run locally

```sh
npm install
npm run dev
```

By default, Vite proxies `/api/v1` to `https://localhost:7265`, using the API host you provided. To use another API origin, set `VITE_API_BASE_URL` to its `/api/v1` URL. When the frontend and API are hosted separately outside local development, configure the API's CORS policy or a reverse proxy to allow the frontend origin.

Create a production build with `npm run build`.

The Swagger document does not define response schemas for most endpoints. The UI accepts common list wrappers and reports an error for an unexpected response shape rather than silently substituting demo data.
