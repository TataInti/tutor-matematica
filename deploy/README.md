# Publicar el tutor en educa360.com.ar

El tutor corre en el VPS de Hostinger que tiene Docker y Traefik. Traefik recibe las visitas en los puertos 80 y 443, saca solo el certificado HTTPS (Let's Encrypt) y se las pasa al contenedor del tutor, que no publica ningún puerto propio.

## 1. DNS

En hPanel → Dominios → educa360.com.ar → Zona DNS:

- `A` de `@` → la IP del VPS (ya está hecho).
- Para que también ande `www.educa360.com.ar`: cambiar el registro `www` (hoy es un `CNAME` al CDN de Hostinger) por un `A` → la misma IP, y agregar `` || Host(`www.educa360.com.ar`) `` a la regla de Traefik en `hostinger.yml`. Mientras `www` apunte a otro lado no hay que agregarlo: Traefik no podría sacar el certificado.

## 2. El cliente de Google

1. Entrá a <https://console.cloud.google.com/> con la cuenta que va a administrar el tutor y creá un proyecto (por ejemplo «Educa360»).
2. **APIs y servicios → Pantalla de consentimiento de OAuth** (o «Google Auth Platform → Branding»):
   - Tipo de usuario: **Externo**.
   - Nombre de la aplicación: «Tutor de matemática Educa360», correo de asistencia y el tuyo como contacto.
   - Dominio autorizado: `educa360.com.ar`.
   - Permisos: alcanza con los básicos (`openid`, `email`, `profile`), que no necesitan verificación de Google.
   - Publicala («Publicar aplicación» → En producción). En modo «Prueba» solo pueden entrar las cuentas que cargues como usuarios de prueba y la sesión de Google vence a los 7 días.
3. **Credenciales → Crear credenciales → ID de cliente de OAuth**:
   - Tipo: **Aplicación web**.
   - Orígenes autorizados de JavaScript: `https://educa360.com.ar`.
   - URI de redireccionamiento autorizados: `https://educa360.com.ar/auth/google` (exacto, sin barra al final).
4. Copiá el **ID de cliente** y el **secreto del cliente**.

## 3. Las variables

| Variable | Valor |
|---|---|
| `GOOGLE_CLIENT_ID` | El ID de cliente (termina en `.apps.googleusercontent.com`). |
| `GOOGLE_CLIENT_SECRET` | El secreto del cliente. |
| `SESION_SECRETO` | 64 caracteres al azar: `openssl rand -hex 32`. Si cambia, todos tienen que volver a entrar. |
| `CORREOS_PERMITIDOS` | Los Gmail de quienes pueden entrar, separados por comas. Vacío: cualquier cuenta de Google. |
| `OPENROUTER_*` | Opcionales, para el tutor con IA (ver el README principal). |

`URL_PUBLICA` ya está fija en `hostinger.yml`.

## 4. Desplegar o actualizar

El administrador de Docker de Hostinger **no armó imágenes** en las pruebas (con `build:`, la acción figuraba como exitosa y no aparecía ningún contenedor). Por eso `hostinger.yml` usa la imagen oficial de Python, y el contenedor descarga de GitHub el código del commit indicado en `VERSION` la primera vez que arranca (tarda menos de un minuto).

1. Subí los cambios a GitHub (`git push`).
2. En `hostinger.yml`, reemplazá `COMMIT` por el commit completo que querés publicar (`git rev-parse HEAD`).
3. Creá el proyecto **`educa360-tutor`** con ese contenido y las variables del paso 3: en hPanel → VPS → Administrador de Docker → «Componer», o con la API de Hostinger (`vps_docker_create`). Si el proyecto ya existe, se reemplaza; el volumen `datos` se conserva.
4. Revisá <https://educa360.com.ar/health> (tiene que decir `ok`). El primer certificado puede tardar un minuto.

También se puede actualizar por SSH (`ssh root@<IP del VPS>`): el proyecto vive en `/docker/educa360-tutor/`, con las variables en `.env`. Ahí, después de cambiar `VERSION` en `docker-compose.yml`, alcanza con `docker compose up -d`.

## Datos y copias de seguridad

Todo vive en el volumen `educa360-tutor_datos` (en el VPS, dentro de `/var/lib/docker/volumes/`):

- `cuentas.db`: quién entró alguna vez (correo, nombre y foto de Google).
- `usuarios/<n>.db`: el progreso de cada persona, una base por cuenta.

Para una copia, desde el VPS:

```bash
docker run --rm -v educa360-tutor_datos:/datos -v "$PWD":/copia alpine tar czf /copia/tutor-$(date +%F).tar.gz -C /datos .
```

Borrar el proyecto **con** sus volúmenes borra todo el progreso.
