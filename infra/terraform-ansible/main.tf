
locals {
  noeuds = {
    web1 = { ssh = 2221, http = 8081 }
    web2 = { ssh = 2222, http = 8082 }
  }
}

resource "docker_image" "noeud" {
  name = "smartcampus-ansible-node:1.0"

  build {
    context = "${path.module}/noeud"
  }

  triggers = {
    dockerfile = filesha1("${path.module}/noeud/Dockerfile")
    cle        = filesha1("${path.module}/noeud/cle.pub")
  }
}

resource "docker_container" "web" {
  for_each = local.noeuds

  name     = each.key
  hostname = each.key
  image    = docker_image.noeud.image_id

  ports {
    internal = 22
    external = each.value.ssh
    ip       = "127.0.0.1"
  }

  ports {
    internal = 80
    external = each.value.http
    ip       = "127.0.0.1"
  }
}
