
pipeline {
    agent any

    tools {
        nodejs 'NodeJS-24'
    }

    options {
        skipDefaultCheckout()
        disableConcurrentBuilds()
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Build') {
            steps {
                sh 'node --version'
                sh 'npm --version'

                dir('backend') {
                    sh 'npm ci'
                    sh 'npm run build'
                }
            }
        }

        stage('Test') {
            environment {
                DATABASE_URL = credentials('smartcampus-ci-database-url')
                NODE_ENV = 'test'
                MAIL_SENDER = 'development'
            }

            steps {
                dir('backend') {
                    sh 'npm run db:migrate'
                    sh 'npm test'
                }
            }
        }

        stage('Archive') {
            steps {
                archiveArtifacts artifacts: 'backend/dist/**',
                                 fingerprint: true
            }
        }
    }
}
