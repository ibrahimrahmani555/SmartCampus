# SmartCampus — TP 7 Ansible

## Objectif

Automatiser la configuration des serveurs web SmartCampus avec Ansible sur une infrastructure provisionnée par Terraform et Docker.

## Technologies

- Docker
- Terraform
- Ansible
- Ansible Vault
- Nginx
- Jinja2
- SSH
- Ubuntu WSL2

## Architecture

| Serveur | Port SSH | Port HTTP |
|---|---|---|
| web1 | 2221 | 8081 |
| web2 | 2222 | 8082 |

## Installation et déploiement

Depuis la racine du projet, générer une clé SSH si elle n'existe pas déjà :

```bash
ssh-keygen -t ed25519 -f ~/.ssh/smartcampus_ansible
cp ~/.ssh/smartcampus_ansible.pub infra/terraform-ansible/noeud/cle.pub
```

Provisionner l'infrastructure :

```bash
cd infra/terraform-ansible
terraform init
terraform validate
terraform plan
terraform apply
```

Générer l'inventaire Ansible :

```bash
mkdir -p ../ansible/inventaire
terraform output -raw inventaire > ../ansible/inventaire/hosts.ini
cd ../ansible
```

Vérifier les clés d'hôtes SSH avant d'accepter les connexions :

```bash
docker exec web1 ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
docker exec web2 ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub
ssh -i ~/.ssh/smartcampus_ansible -p 2221 ansible@127.0.0.1 hostname
ssh -i ~/.ssh/smartcampus_ansible -p 2222 ansible@127.0.0.1 hostname
```

Tester les connexions :

```bash
ansible all -m ping
```

Exécuter le playbook :

```bash
ansible-playbook site.yml --ask-vault-pass
```

Le mot de passe Vault doit être communiqué séparément aux membres autorisés. Le fichier Vault contient uniquement un secret de démonstration.

## Validation

```bash
curl -I http://127.0.0.1:8081
curl -I http://127.0.0.1:8082
```

Les deux serveurs doivent retourner HTTP 200 OK.

Une deuxième exécution du playbook permet de vérifier l'idempotence.

## Résultats

- Provisionnement automatique des deux serveurs.
- Génération de l'inventaire depuis Terraform.
- Installation et configuration automatique de Nginx.
- Déploiement de pages personnalisées avec Jinja2.
- Utilisation des variables, handlers et rôles Ansible.
- Gestion des secrets avec Ansible Vault.
- Reconstruction et redéploiement réussis.
- Idempotence confirmée : changed=0 et failed=0.

## Sécurité

Les clés privées SSH, les fichiers Terraform State et les mots de passe ne sont pas versionnés.

Cette infrastructure est destinée à un laboratoire local et non à un environnement de production.

## Jira

SC-80 — Configurer l'infrastructure SmartCampus avec Ansible.
