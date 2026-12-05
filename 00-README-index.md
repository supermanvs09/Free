# adapID AI CIRM — NHI Security: On-Premises Application Integration Guides

## Overview

These guides explain how adapID connects to the **on-premises applications** that banks and large Indian enterprises run, in the same way the AWS guide connects with `SecurityAudit` and `ViewOnlyAccess`.

Every guide follows the same pattern: **what non-human identities (NHIs) live in the application**, **the exact read-only access we need**, **simple setup steps**, **how usage is monitored**, **how it is secure**, **how to revoke**, and **source links**.

## Deployment model for on-premises applications

Because these applications are inside the client's network, we use **Model 3 — On-Premises**: the adapID platform runs on the client's servers, so it reaches each application over the internal network. Nothing is opened to the internet. If the platform is hosted outside, a small **outbound-only collector** runs in the client's network and sends data out over HTTPS (the client never opens an inbound port).

## Security principles (same for every application)

| Security property | How it is enforced |
|---|---|
| Read-only by default | A dedicated service account with view-only permissions; write access is separate and opt-in |
| No secret values | We read names, types, dates, owners and logs; never passwords, keys or tokens' values |
| No shared administrator | No admin, root, SYSDBA, cluster-admin or Domain Admin accounts |
| Short-lived credentials | Tokens with expiry, certificates, or Kerberos/gMSA; no passwords sent by e-mail |
| No inbound access | Logs are pushed out by the client's forwarder; the platform calls only internal APIs |
| Client-controlled revocation | Delete the account, token or log forwarder at any time |
| Full audit trail | Every action is visible in the application's own audit log |

## The same six steps everywhere

1. **Create a dedicated read-only account** in the application (never a person's account).
2. **Give only the permissions listed** in the guide.
3. **Turn on the audit or connection log** the guide names (client's change window).
4. **Forward the log** to the adapID platform (or let the collector read it).
5. **Enter the connection details** in the dashboard (Integrations → application).
6. **Click Verify.** The dashboard confirms: reachable, permissions work, events arriving.

## The guides

| # | Application | File | Access adapID needs (summary) |
|---|---|---|---|
| 1a | Kong (API gateway) | `01a-api-gateway-kong.md` | `read-only` RBAC role + audit log |
| 1b | WSO2 API Manager | `01b-api-gateway-wso2.md` | Admin REST API read scope |
| 1c | IBM API Connect | `01c-api-gateway-ibm-api-connect.md` | View-only custom role |
| 1d | Apigee hybrid | `01d-api-gateway-apigee-hybrid.md` | `apigee.developerapps.list` |
| 2 | F5 BIG-IP | `02-f5-big-ip.md` | Read-only role + token auth + audit syslog |
| 3a | Kubernetes | `03a-kubernetes.md` | Custom read-only ClusterRole + audit log |
| 3b | VMware vCenter | `03b-vmware-vcenter.md` | Cloned Read-only role + syslog |
| 3c | Red Hat OpenShift | `03c-openshift.md` | Custom read-only ClusterRole + audit forwarding |
| 4 | HashiCorp Vault | `04-hashicorp-vault.md` | Audit device (no token) or metadata-only policy |
| 5a | Oracle Database | `05a-oracle-database.md` | `CREATE SESSION` + `AUDIT_VIEWER` |
| 5b | SQL Server | `05b-sql-server.md` | `VIEW SERVER STATE` / audit file read |
| 5c | PostgreSQL | `05c-postgresql.md` | Log forwarding / `pg_read_all_stats` |
| 5d | MySQL / MariaDB | `05d-mysql-mariadb.md` | Audit log + select-only user |
| 5e | MongoDB | `05e-mongodb.md` | Audit log forwarding (Enterprise/Atlas) |
| 6 | Jenkins | `06-jenkins.md` | `Overall/Read` + `Credentials/View` |
| 7 | GitLab | `07-gitlab.md` | `read_api` + `read_repository` |
| 8 | GitHub Actions (GHES) | `08-github-actions.md` | GitHub App read + Secrets/Runners read |
| 9a | Apache Kafka | `09a-apache-kafka.md` | List-ACL principal + broker logs |
| 9b | RabbitMQ | `09b-rabbitmq.md` | `monitoring` tag user |
| 9c | IBM MQ | `09c-ibm-mq.md` | Display authority |
| 9d | ActiveMQ | `09d-activemq.md` | Audit log forwarding |
| 10a | CyberArk | `10a-cyberark-pam.md` | Audit role + List accounts + View Safe Members |
| 10b | Delinea Secret Server | `10b-delinea-secret-server.md` | TLS syslog/CEF events |
| 10c | BeyondTrust Password Safe | `10c-beyondtrust-password-safe.md` | API registration + User Audits (Read) |
| 11a | Control-M | `11a-control-m.md` | Automation API role (Browse level) |
| 11b | AutoSys | `11b-broadcom-autosys.md` | Job-definition export |
| 11c | IBM z/OS batch (RACF) | `11c-mainframe-zos-batch.md` | IRRDBU00 / IRRADU00 exports |
| 12a | Active Directory | `12a-active-directory.md` | Low-privilege LDAP read + Windows Event Forwarding |
| 12b | SAP | `12b-sap.md` | Table exports + Security Audit Log |
| 12c | Splunk | `12c-splunk.md` | `list_tokens_all` + `_audit` search |
| 12d | WebSphere / WebLogic / Tomcat | `12d-app-servers-websphere-weblogic-tomcat.md` | Masked config export + audit logs |
| 12e | Azure DevOps Server | `12e-azure-devops-server.md` | Read-scope PAT |
| 12f | Indian banking stack | `12f-indian-banking-applications.md` | See the layers above |
| 13 | Gitea, Forgejo, Perforce | `13-appendix-gitea-forgejo-perforce.md` | Read scopes / log shipping |
| 14 | Making the product proactive; difficulties | `14-proactive-and-difficulties.md` | — |

## How reliable are these guides?

- **Facts come from the vendors' own pages** wherever we could read them. Each guide lists its sources and a **"Confirm with the client"** section for anything we could not confirm.
- **Read in full (strong):** HashiCorp Vault, Active Directory events, SQL Server, Oracle, PostgreSQL, Kubernetes, GitLab, GitHub Enterprise Server audit log, Splunk, z/OS SMF 80, SAP user types.
- **Search summaries only (confirm before promising):** OpenShift (Red Hat's site blocked automated reading), Kong, WSO2, Apigee, IBM API Connect, F5 roles, IBM MQ authority names, RabbitMQ log text, Control-M run-as, CyberArk permissions, BeyondTrust syslog, Jenkins permission names.
- **Not researched yet:** Automic Automation, IBM/HCL Workload Automation, ActiveMQ Classic, Axway, MuleSoft, Redis, Cassandra, Elasticsearch, SAP HANA, Db2, Teradata, Hadoop, Rancher, NSX, Nutanix, Proxmox, OpenStack, Hyper-V, Linux/Windows hosts, TeamCity, Bamboo, Octopus, Argo CD, AWX/Ansible, Artifactory, Nexus, Harbor, Tenable/Qualys, Veeam, Puppet/Chef, Informatica, managed file transfer, RPA robots, Exchange/SharePoint, ACF2/Top Secret, IBM i, core-banking vendor products.
- **Known design caution:** some products (for example Kong key authentication) may return real key values to a read-only user. In those guides the collector keeps only a hash and discards the value; confirm on the client's version.
