# HelpScan Salud — API Backend

Backend modular y multitenant de **HelpScan Salud**, la variante de HelpScan para la digitalización y
armado de expedientes de prestaciones médicas (ej: IOMA). Desarrollado con **NestJS**, **sequelize-typescript**
y **PostgreSQL**.

---

## 📋 Módulos

### Dominio de salud
| Módulo | Ruta | Descripción |
| :--- | :--- | :--- |
| `PatientsModule` | `/api/patients` | Pacientes de cada empresa (datos personales y afiliación). |
| `BenefitTypesModule` | `/api/benefit-types` | Tipos de prestación y los tipos de documento que exige cada una (checklist). |
| `CaseFilesModule` | `/api/case-files` | Expedientes de prestación por paciente: checklist, asociación de hojas y generación de documentos. |
| `DocumentsModule` | `/api/documents` | PDFs escaneados: carga web, FTP y canales; OCR/IA; tipos de documento; bandeja "Por clasificar". |

### Plataforma
| Módulo | Ruta | Descripción |
| :--- | :--- | :--- |
| `CompaniesModule` | `/api/companies` | Tenants: alta, estado, módulos habilitados y límites. |
| `UsersModule` / `RoleModule` / `PermissionsModule` | `/api/users`, `/api/role`, `/api/permissions` | Usuarios por empresa, roles y permisos `ACCION_ENTIDAD`. |
| `AuthModule` | `/api/auth` | JWT (`/signin`, `/signup`, `/me`), valida usuario y empresa activos. |
| `PlansModule` | `/api/plans` | Planes y cupos: **hojas por mes**, almacenamiento y usuarios. |
| `FtpDevicesModule` | `/api/ftp-devices` | Impresoras / multifunción que escanean por FTP (SFTPGo). |
| `ChannelsModule` | `/api/channels` | Recepción de PDFs por Email, WhatsApp y Telegram. |
| `AuditModule` | `/api/audit` | Registro inmutable de acciones (incluye lecturas de datos de salud). |
| `NotificationsModule` | `/api/notifications` | WebSocket (`/notifications`) y Web Push. Sin datos clínicos en el contenido. |
| `SecurityModule` | `/api/security` | Registro de accesos y monitoreo. |
| `DemoRequestsModule` | `/api/demo-requests` | Solicitudes de demo desde el sitio. |
| `UploadsModule` | `/api/uploads` | Avatares y logos. |

---

## 📄 Cupo mensual por hojas

Los planes se miden en **hojas procesadas por mes** (`plans.max_pages`), no en archivos:

- Cada carga suma las hojas del PDF a `company_monthly_usage.pages_count` del mes en curso.
- Al llegar al límite **se bloquea la carga** hasta el mes siguiente. Eliminar archivos no devuelve hojas.
- Los documentos generados a partir de otro (separar hojas / generar documentos) no consumen hojas,
  solo almacenamiento.

---

## 🗂️ Bandeja "Por clasificar"

`GET /api/documents?scope=inbox` devuelve los documentos que todavía tienen hojas sin asociar:
sin tipo de documento, no archivados enteros en un expediente y con hojas asignadas < `page_count`.
Las hojas asignadas salen de `case_file_documents.pages` y de los documentos derivados (`source_parts`).
`GET /api/documents/facets?scope=inbox|all` respeta el mismo filtro.

### Asociar hojas a un expediente

- `GET /api/case-files?documentId=` — expedientes que ya contienen hojas de ese documento.
- `GET /api/case-files/:id/page-selections?documentId=` — hojas ya asociadas.
- `PUT /api/case-files/:id/page-selections` — reemplaza la asociación (`{ documentId, selections: [{ requirementId, pages, title? }] }`).
- `POST /api/case-files/:id/generate-documents` — con el expediente completo, genera un PDF por tipo de documento.

---

## 📄 Procesamiento de PDFs grandes (OCR / IA)

| Variable | Default | Qué hace |
| :--- | :--- | :--- |
| `DOCUMENT_UPLOAD_MAX_MB` | `500` | Tamaño máximo por PDF subido desde el portal. |
| `OCR_FULL_PAGE_LIMIT` | `3` | En documentos chicos, solo las primeras N hojas pasan por OCR completo y se envían a la IA. |
| `DOCUMENT_BATCH_PAGE_THRESHOLD` | `5` | Con más hojas el PDF es un **lote**: se lee solo el encabezado de cada hoja y no se clasifica con IA. |
| `OCR_REQUEST_TIMEOUT_MS` | `1800000` | Espera máxima de la respuesta del microservicio OCR. |

El texto por hoja se guarda en `documents.page_texts`. "Sugerir grupos con IA"
(`POST /api/document-tools/:id/split-suggestion`) envía esos encabezados en una sola consulta.

---

## 📂 Almacenamiento

Los archivos se guardan aislados por empresa bajo `STORAGE_ROOT_PATH` (en Docker: `/usr/src/app/uploads`,
montado desde `/data/hc-scan/uploads`). Con `VAULT_ENCRYPTION_ENABLED=true` los PDFs se cifran en disco con
`VAULT_ENCRYPTION_KEY`.

> ⚠️ El volumen `/data/hc-scan/uploads`, el salt interno del cifrado y la ruta de SFTPGo conservan el nombre
> histórico a propósito: cambiarlos deja inaccesibles los archivos existentes.

---

## ⚙️ Variables de entorno

| Grupo | Variables |
| :--- | :--- |
| Base de datos | `DATABASE_URL` o `DATABASE_HOST`, `DATABASE_PORT`, `DATABASE_NAME`, `DATABASE_USER`, `DATABASE_PASSWORD` |
| Servidor | `NODE_ENV`, `PORT`, `HOST`, `DB_DIALECT` |
| Seguridad | `JWT_SECRET` (o `JWT_SECRET_KEY`), `VAULT_ENCRYPTION_ENABLED`, `VAULT_ENCRYPTION_KEY`, `MONITOR_BRIDGE_KEY`, `IPINFO_TOKEN` |
| Almacenamiento | `STORAGE_ROOT_PATH`, `STORAGE_ROOT`, `UPLOADS_DIR` |
| OCR / IA | `OCR_SERVICE_URL`, `EXTRACTION_MODE`, `GEMINI_API_KEY`, `GEMINI_MODEL` |
| FTP (SFTPGo) | `SFTPGO_ADMIN_URL`, `SFTPGO_ADMIN_USER`, `SFTPGO_ADMIN_PASSWORD`, `SFTPGO_STORAGE_ROOT`, `SFTPGO_WEBHOOK_SECRET`, `FTP_PUBLIC_HOST`, `FTP_PLAIN_PORT`, `FTP_FTPS_PORT`, `FTP_SFTP_PORT`, `FTP_PASSIVE_PORTS`, `COOLIFY_FQDN` |
| Correo | `SMTP_*`, `SMTP_FROM_NAME`, `SMTP_FROM_EMAIL`, `DEMO_REQUEST_TO_EMAIL` |
| Web Push | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` |

`DB_FORCE_SYNC` debe quedar en `false` (o sin definir) en producción.

---

## 🛠️ Comandos

```bash
pnpm install
pnpm start:dev      # desarrollo con recarga
pnpm build          # compilación
pnpm test           # tests (jest)
pnpm lint
```
