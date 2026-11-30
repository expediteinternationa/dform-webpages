# dform-webpages

## Run with Docker

Build the image from the repository root:

```sh
docker build -t dform-webpages .
```

Create `dform/.env` from `dform/.env.example` and set your SMTP settings and
unique career-admin credentials. The `.env` file is excluded from the image;
pass it to the container at runtime:

```sh
docker run --name dform-webpages -p 8080:80 \
  --env-file dform/.env \
  -v dform-data:/var/www/html/data \
  dform-webpages
```

docker run --name dform-webpages -p 18080:80 --env-file dform/.env -v dform-data:/var/www/html/data dform-webpages