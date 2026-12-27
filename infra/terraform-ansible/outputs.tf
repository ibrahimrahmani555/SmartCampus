
output "inventaire" {
  value = templatefile("${path.module}/hosts.tftpl", {
    noeuds = local.noeuds
  })
}
