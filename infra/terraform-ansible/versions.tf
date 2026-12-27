terraform {
  required_version = ">= 1.10, < 2.0"

  backend "local" {}

  required_providers {
    docker = {
      source  = "kreuzwerker/docker"
      version = "~> 4.2.0"
    }
  }
}

provider "docker" {
  host = "unix:///var/run/docker.sock"
}
