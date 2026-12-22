
pipeline {
    agent any

    environment {
        REGISTRY = "localhost:5000"
        IMAGE_NAME = "student-demo-app"
    }

    stages {

        stage('1. Checkout Code') {
            steps {
                checkout scm
            }
        }

        stage('2. Application Build & Test') {
            steps {
                echo "Verifying Python syntax..."
                bat 'python -m py_compile app.py'
            }
        }

        

stage('3. Build & Tag Docker Image') {
    steps {
        withEnv(["PATH+DOCKER=C:\\Users\\Jeevitha\\AppData\\Local\\Programs\\DockerDesktop\\resources\\bin"]) {

            echo "Checking Docker..."

            bat 'where docker'
            bat 'docker --version'
            bat 'docker ps'

            echo "Building Docker image..."

            bat "docker build -t ${REGISTRY}/${IMAGE_NAME}:${BUILD_NUMBER} -t ${REGISTRY}/${IMAGE_NAME}:latest ."
        }
    }
}



        stage('4. Push Image to Registry') {
            steps {
                echo "Pushing images to local registry..."

                bat "docker push ${REGISTRY}/${IMAGE_NAME}:${BUILD_NUMBER}"
                bat "docker push ${REGISTRY}/${IMAGE_NAME}:latest"
            }
        }
    }

    post {
        success {
            echo "Pipeline succeeded! Image pushed to local registry."
        }

        failure {
            echo "Pipeline failed. Check Console Output."
        }
    }
}
