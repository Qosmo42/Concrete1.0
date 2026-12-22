pipeline {
    agent any

    stages {

        stage('Checkout') {
            steps {
                echo 'GitHub Repository Connected'
            }
        }

        stage('Build') {
            steps {
                echo 'Python Build Started'
                bat '"C:\\Users\\MANUSHREE S\\AppData\\Local\\Programs\\Python\\Python312\\python.exe" --version'
            }
        }

        stage('Execute') {
            steps {
                bat '"C:\\Users\\MANUSHREE S\\AppData\\Local\\Programs\\Python\\Python312\\python.exe" main.py'
            }
        }

        stage('Success') {
            steps {
                echo 'Project Executed Successfully!'
            }
        }
    }
}
