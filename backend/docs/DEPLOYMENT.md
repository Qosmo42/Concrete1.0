# Backend Build & Deployment Guide

## Packaging the Executable JAR

From the `backend/` directory (requires JDK 17+ and Maven 3.8+):

```bash
mvn clean package -DskipTests
```

Run the packaged JAR directly:

```bash
export DB_USER=root
export DB_PASSWORD="your-mysql-password"
export ADMIN_PASSWORD="your-strong-admin-password"
java -jar target/helphands-backend-1.0.0.jar
```

## Running with Docker

A multi-stage `Dockerfile` is provided in `backend/Dockerfile` (`maven:3.9-eclipse-temurin-17` build stage → `eclipse-temurin:17-jre` runtime stage).

Build the image:

```bash
cd backend
docker build -t helphands-backend .
```

Run the container (supplying your MySQL connection URL and secrets at runtime):

```bash
docker run --rm -p 8080:8080 \
  -e SPRING_DATASOURCE_URL="jdbc:mysql://host.docker.internal:3306/helphands?createDatabaseIfNotExist=true" \
  -e DB_USER=root \
  -e DB_PASSWORD="your-mysql-password" \
  -e ADMIN_PASSWORD="your-strong-admin-password" \
  helphands-backend
```

## Deployment Checklist

- Set strong values for `DB_PASSWORD` and `ADMIN_PASSWORD` in your host's secret manager (never commit `.env`).
- Override `SPRING_DATASOURCE_URL` to point to your managed MySQL 8 instance.
- Verify the frontend origin matches the configured CORS policy (`http://localhost:5173` by default in `HelpHandsApplication.java`).
- Confirm port `8080` is reachable from your reverse proxy or frontend server.
