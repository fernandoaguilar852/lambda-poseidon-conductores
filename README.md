# Lambda conductores (Poseidon)

API HTTP de conductores. Función `poseidon-conductores-prod`, handler `index.handler`, detrás de la API
existente `poseidon-api-prod` con el autorizador JWT de Cognito. **Este proyecto es autocontenido**: todo lo
necesario para compilar y desplegar está en esta carpeta.

## Estructura
```
conductores/
├── template.yaml        SAM: función, rol, logs, integración y rutas en la API EXISTENTE
├── samconfig.toml       parámetros de despliegue (stack, región, IDs de infraestructura)
├── swagger.yaml         CONTRATO OpenAPI 3.0.3 de los endpoints (mantener al día)
├── package.json         dependencias y script de build
├── tsconfig.json        alias @poseidon/core|db|aws -> src/core|db|aws
└── src/
    ├── handler/
    │   ├── index.ts         entrada de la lambda (handler)
    │   └── controller.ts    RUTAS del endpoint  <-- aquí se agregan endpoints
    ├── core/
    │   ├── conductores/service.ts   reglas de negocio de conductores
    │   └── shared/                  errores, paginación, schemas zod, puertos (Repos)
    ├── db/                  repositorios genéricos por tabla, RLS por tenant, idempotencia
    ├── aws/                 conexión a RDS (secreto en Secrets Manager), cola SQS
    └── api/shared/          handler común: auth (claims), router, respuestas, errores
```

## Cómo se despliega
Requisitos: Node >= 20, **SAM CLI reciente** (la 1.114 no sabe compilar `nodejs22.x`), credenciales AWS con
permisos de CloudFormation, Lambda, IAM, API Gateway, Logs y S3.

```bash
cd lambdas-fuentes/conductores
npm install          # esbuild y dependencias
sam validate
sam build            # compila src/ con esbuild -> .aws-sam/build (index.mjs)
sam deploy           # muestra el changeset y pide confirmación
```
`sam build` **recompila `src/` en cada despliegue**: cualquier cambio de código llega a AWS con `build + deploy`.
Si tu SAM CLI es antigua, para una prueba local de la cadena: `sam build --parameter-overrides Runtime=nodejs20.x`.

## Agregar un endpoint
1. Reglas de negocio: método nuevo en `src/core/conductores/service.ts` (validaciones con zod).
2. Ruta: añadir un objeto a `routes` en `src/handler/controller.ts`
   (`{ method, path, rol, idempotent?, handle }`; roles: `consulta` < `despachador` < `admin`).
3. **Agregar la ruta en `template.yaml`** (recurso `AWS::ApiGatewayV2::Route`, copiando una de las existentes y
   usando el mismo `AuthorizerId`). Las rutas son **explícitas por método** (GET/POST `/v1/conductores`,
   GET/PUT/DELETE `/v1/conductores/{id}`). No usar `ANY`: una ruta `ANY` con JWT atrapa también el `OPTIONS` del
   preflight CORS y responde 401, y el navegador (Amplify) bloquea las peticiones.
4. **Actualizar `swagger.yaml`** con el endpoint nuevo (ruta, parámetros, cuerpo, respuestas y errores).
5. `npm run build` para comprobar que compila, luego `sam build && sam deploy`.

## Prueba local contra la BD (solo lectura)
Con `DATABASE_URL_APP` (rol `poseidon_app`) y `NODE_EXTRA_CA_CERTS` apuntando al certificado de RDS, importar
`dist/index.mjs` (`npm run build`) e invocar `handler` con un evento HTTP API 2.0 con los claims
`custom:tenant_id` y `sub`. No definir `DATABASE_URL_APP` en la nube: el código lo ignora en Lambda.

## Probar con Postman
Carpeta `postman/`: importar `poseidon-conductores.postman_collection.json` y `poseidon.postman_environment.json`,
y elegir el environment. Las 5 peticiones ya traen los encabezados obligatorios (`message-uuid`, `request-app-id`,
`Idempotency-Key` en el POST).

**Token.** El app client de Cognito no permite login con usuario y clave (`USER_PASSWORD_AUTH` deshabilitado) y
Postman no sabe hacer SRP, pero sí está habilitado `REFRESH_TOKEN_AUTH`. Se obtiene **una sola vez** el *refresh
token* y la colección renueva el ID token sola (script *pre-request*; el ID token dura ~1 h).

- **Sin frontend** (lo habitual mientras no esté desplegado): usar la herramienta del repositorio:
  ```bash
  cd lambdas-fuentes/herramientas/obtener-token && npm install      # una vez
  node token.mjs usuario@empresa.com --refresh                      # pide la clave sin mostrarla
  ```
  Pegar el *refresh token* impreso en la variable de entorno `refreshToken`.
- **Con frontend desplegado:** copiarlo de DevTools > Application > Local Storage > clave
  `CognitoIdentityServiceProvider.<clientId>.<usuario>.refreshToken`.

En ambos casos pegarlo en *Current value* (no *Initial value*, para que no se sincronice). **Es una credencial: no
compartirla ni subirla al repositorio.**

Renovación manual con curl (devuelve `AuthenticationResult.IdToken`):
```bash
curl -s -X POST https://cognito-idp.us-east-1.amazonaws.com/ \
  -H "Content-Type: application/x-amz-json-1.1" \
  -H "X-Amz-Target: AWSCognitoIdentityProviderService.InitiateAuth" \
  -d '{"AuthFlow":"REFRESH_TOKEN_AUTH","ClientId":"<clientId>","AuthParameters":{"REFRESH_TOKEN":"<refreshToken>"}}'
```

## Notas importantes
- **Código recuperado.** Los fuentes salen del source map del bundle entregado (sin acceso al repositorio
  original). Se verificó que el bundle compilado desde `src/` responde igual que el original (lista, 404, 401,
  400, ruta inexistente) contra la BD real. No venían los archivos de **tipos** (`model.ts`, `schema.ts`): por eso
  `src/db/schema.ts` es un reemplazo mínimo y `tsc` no está habilitado como verificación; el build es con esbuild.
- Esta carpeta incluye su propia copia de `api/ core/ db/ aws/`. Si otras lambdas hacen lo mismo habrá código
  duplicado: considerar extraer un paquete compartido cuando se unifiquen.
- No se define `RNDC_QUEUE_URL`: conductores no publica en SQS.
- El secreto (`poseidon/db/app`) solo se referencia por ARN; nunca guardar claves en el repositorio.
