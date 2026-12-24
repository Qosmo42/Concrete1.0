# Start from a small official image that already has Python installed
FROM python:3.12-slim

# Work inside the /app folder in the container
WORKDIR /app

# Copy the application files into the container
COPY smart-fashion-main/ /app/

# The app listens on this port (hosting services can override it with PORT)
EXPOSE 8080

# The command that runs when the container starts
CMD ["python", "server.py"]