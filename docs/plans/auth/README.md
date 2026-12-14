# Migrar las cuentas web a Better Auth y conectar Claude y ChatGPT

Al cerrar el plan, **los usuarios de producción ya se autentican con Better Auth**. El proveedor manual y la lectura de JWT web habrán desaparecido. El diario, las claves de API, sus JWT y `/v1/mcp` conservan el contrato actual. Claude y ChatGPT acceden mediante OAuth con PKCE y consentimiento en `/mcp`. Este PR solo propone el plan. Todas las casillas de implementación siguen pendientes.

[Arquitectura y contratos](../../adr/0005-authentication-and-authorization.md) · [OAuth y herramientas](oauth.md) · [Verificación y recuperación](checks.md) · [Laboratorio reproducible](lab.md)

## Orden y dependencias

| Entregas | Qué cambia para quien usa OCT                                                               | Qué permite avanzar                                                                        |
| -------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| P01–P06  | Mismos endpoints, registro y login manual.                                                  | Contratos reproducidos y permisos centralizados.                                           |
| P07–P09  | Next mantiene la cookie. La API valida la sesión.                                           | Recuperación instalada y ensayada antes del primer cambio de esquema.                      |
| P10–P14  | El manual sigue atendiendo producción.                                                      | Better Auth probado en aislamiento y una imagen desplegada capaz de leer los dos esquemas. |
| P15–P16  | Todas las cuentas pasan a Better Auth. Los JWT web anteriores caducan en su fecha original. | Prueba real de acceso con el nuevo proveedor antes de eliminar el manual.                  |
| P17–P30  | OAuth se desarrolla apagado hasta probar ambos clientes.                                    | Cuatro pruebas alojadas sobre cuentas migradas y nuevas.                                   |
| P31–P32  | Solo sesiones Better Auth. Se retiran compatibilidad y documentos temporales.               | Comprobación de producción sobre la versión desplegada.                                    |

Integrar en orden numérico. Las ramas que salen del mismo punto pueden prepararse en paralelo una vez integrado su antecedente. Abrir cada PR desde `origin/main` actualizado y repetir la verificación frente al resultado integrado. Una dependencia de despliegue exige comprobar la versión en servicio. Si integrar despliega automáticamente, la aprobación operativa precede al merge.

```text
P01 → P03 → P04 → P05 → P06
P02 + P06 → P07 → P08 → P09
P09 → P10 → P11 → P12 → P13 → P14 → P15 → P16
P16 → P17 → P18 → P19 → P20 → P21 → P22 → P23
P23 → P24
P23 → P25 → P26
P24 + P26 → P27 → P28
P28 → P29
P28 → P30
P16 + P29 + P30 → P31 → P32
```

Cada sección delimita los archivos y el resultado de **un** PR. `A` designa `apps/api/src`, `W` designa `apps/web/src`, `F` designa `.claude/skills`. Las rutas sin prefijo son relativas a `A`. Siempre se incluyen las pruebas del área, `apps/api/test/*.e2e-spec.ts`, `apps/web/test` y los modelos y recetas afectados. «SQL» incluye `db/schema.ts`, `apps/api/drizzle`, sus snapshots y prueba de migración. «Deps» incluye catálogo, manifiesto y lockfile. Antes de marcar cualquier PR se aplica la [verificación común](checks.md), incluida la comparación de rendimiento indicada en su última casilla. **Revisión** exige al operador comprobar la interacción o el procedimiento antes de integrar.

### P01 · Congelar lo que ve un cliente

- [ ] Desde main. Solo pruebas de auth, registro, API tokens, Settings y MCP.
- [ ] Capturar estados, cuerpos, expiración, cookies, lista de herramientas y denegaciones actuales. Datos sintéticos y resumen saneado de atributos. Nunca publicar valores ni capturas de credenciales. P02 debe preceder a cualquier evidencia sensible.
- [ ] Pruebas con dos dueños y reloj controlado. En vivo crear clave, canjear, leer agua, listar herramientas, borrar la clave y repetir. Clave 401, JWT aún válido hasta 600 s y perfil 403.
- [ ] Rendimiento L, K y M. Reversión por commit.

### P02 · Proteger la evidencia

- [ ] Desde main. `F/verify-open-calorie-tracker/{proof,control-oct,drive}.ts` y pruebas del arnés.
- [ ] Ocultar cookies, contraseñas, claves, tokens opacos, códigos, state, verifier, assertions, query, Location y cuerpos sensibles antes de escribir pruebas. Excluir pantalla de credenciales y redirects del vídeo.
- [ ] Inyectar marcadores únicos en éxito y fallo. Ejecutar doctor y captura local. Buscar los marcadores en transcripción, imágenes y artefactos. Cero coincidencias, estados y rutas legibles.
- [ ] Rendimiento V. Ante fuga suspender publicación y corregir el filtro antes de continuar.

### P03 · Quitar el ciclo de claves

- [ ] Tras P01. `auth/{auth.module,auth.controller,api-keys}`, `settings/api-keys`, `mcp/{mcp.module,mcp.controller}.ts` y `db/seed.ts`.
- [ ] Mover servicio y fábrica de claves a AuthModule, conservar controlador y ruta de Settings. Eliminar ambos `forwardRef`.
- [ ] Pruebas de cifrado, dueño y vencimiento. Arrancar Nest, listar una clave previa, usarla directamente en MCP y observar `lastUsedAt` actualizado en Settings.
- [ ] Rendimiento K. Revertir cableado, sin tocar el cifrado.

### P04 · Hacer explícitos los actores de REST

- [ ] Tras P03. `auth/{auth.service,auth.controller,access-token.guard,api-keys,policy}` y consumidor de `mcp/mcp.controller.ts`.
- [ ] Extraer `ApiKeyAccess` y la verificación compartida de JWT. Resolver la clave o su JWT como `ApiKeyActor`. Sustituir `scopes === undefined` como decisión de privilegio por actores discriminados. Mantener el formato en emisión.
- [ ] Probar firma, algoritmo, iss, aud, exp, sub, scope mal tipado y precedencia método/clase. Reproducir un JWT de main en REST y MCP, otro sin permiso devuelve 403 y la sesión web en MCP da 401.
- [ ] Rendimiento K y M. Volver al verificador previo.

### P05 · Aplicar la misma política al listar y ejecutar

- [ ] Tras P04. `auth/policy`, `mcp/{mcp.controller,mcp.service}.ts`.
- [ ] Centralizar `allowsRoute` y `allowsTool`. El transporte solo entrega el actor verificado. Eliminar el tipo antiguo y actualizar consumidores en esta entrega.
- [ ] Probar las 14 herramientas con permisos completos y parciales. Enviar `tools/call log_food` sin `serving-sizes:write`. No aparece en la lista, devuelve error y no se crea una porción.
- [ ] Rendimiento M. Revertir política y consumidores juntos.

### P06 · Extraer el proveedor manual

- [ ] Tras P05. `auth/{web,auth.service,auth.module}`, `users/users.service.ts` y `settings/password`.
- [ ] El adaptador manual de `WebProvider` implementa `signUp`, `signIn`, `resolve`, `changePassword` y `end`. La reserva de intentos queda en OCT. Encapsular las escrituras del PHC y ordenar los cambios por dueño.
- [ ] Adaptar LoginLock y probar proveedor ficticio, altas simultáneas y doble cambio de contraseña. Conducir cinco fallos, desbloqueo, login y cambio. Solo la nueva contraseña entra. Conservar sesiones.
- [ ] Rendimiento L. Revertir extracción, los hashes siguen legibles.

### P07 · Resolver y cerrar sesiones desde Nest

- [ ] Tras P06 y P02. `auth/{auth.controller,auth.service,web}`, `packages/shared/src/auth.ts`, fixtures web, LogOnce y doctor.
- [ ] Añadir `GET /v1/session` y `POST /v1/logout` sin cambiar setup o login existentes.
- [ ] Migrar los fixtures de éxito y doctor a login real con logout. Conservar JWT de rechazo y compatibilidad. Cubrir tres estados, repetición y caché. Consultar una base vacía, una con usuario, un JWT de API y una sesión web. Solo la última autentica. Logout repetido da 204.
- [ ] Rendimiento S. Volver a la API previa mientras Next aún usa setup.

### P08 · Hacer opaca la cookie en Next · Revisión

- [ ] Tras P07. `W/{proxy.ts,lib/session.ts,clients,app/api}`, fixtures web y arnés.
- [ ] Eliminar decode y verificación local. Una consulta de sesión por navegación, cierre remoto y borrado local. Mantener las variables del despliegue hasta P10. P07 ya debe estar desplegado y responder antes de actualizar Next.
- [ ] Probar token opaco, Strict, redirección y API caída. Navegar registro, login, diario, logout y atrás. No se ve diario privado ni bucles. Forzar fallo al cerrar y comprobar cookie ausente y aviso.
- [ ] Rendimiento S. Revertir Next con proveedor manual.

### P09 · Preparar recuperación antes de crear estado nuevo · Revisión

- [ ] Tras P08. `deploy/{README.md,calorie-deploy}`, pruebas del despliegue y configuración de recuperación.
- [ ] Añadir el bloqueo de restauración de [operación](checks.md). Antes de desplegar P10 verificar versión y simulacro del ejecutable instalado en `~/bin/calorie-deploy` en cada destino. Integrar P09 no lo instala. Retener deploy automático o diferir esos merges hasta acreditar la instalación autorizada.
- [ ] En copia aislada fallar salud con esquema idéntico, distinto e interrupción durante restauración. Verificar retorno a la imagen correcta o mantenimiento sin tráfico hasta sanear la copia.
- [ ] Rendimiento D. Si falla, conservar versión anterior y bloquear activación.

### P10 · Preparar el almacenamiento web

- [ ] Tras P09 instalado y ensayado. Deps de API, SQL, `auth/web/better-auth/schema`, Compose y ejemplos de entorno.
- [ ] Fijar Better Auth, Drizzle adapter y Argon2id según el [laboratorio](lab.md). Añadir campos de usuario compatibles con inserciones antiguas, tablas web vacías, índices y FK. Mantener `password_hash` obligatorio y el escritor manual. Distribuir el secreto web opcional en API y retirar de Next el secreto JWT tras verificar sus consumidores.
- [ ] Validar el esquema con el SDK, cargar el binding nativo en la imagen final y probar bases vacía y poblada. Desde P09 registrar, entrar y cambiar contraseña sobre el esquema ampliado. Cero cuentas de Better Auth creadas por la app.
- [ ] Rendimiento D. Dejar la ampliación y volver a P09.

### P11 · Registrar y entrar con Better Auth en pruebas

- [ ] Tras P10. `auth/web/better-auth/{client,registration,login}` y fixture de esquema convertido fuera de las migraciones de arranque.
- [ ] Implementar `signUp` y `signIn` del [contrato](../../adr/0005-authentication-and-authorization.md). Configurar username, alias interno, Argon2id y transacción. Ejecutar con el límite común de intentos. Sin rutas públicas nuevas ni activación en la app.
- [ ] En base aislada probar setup, carrera 201/409, fallo al crear la cuenta, respuesta perdida y login real. Ensayar nombres de 1 y 32, cambio de caso, nombre inválido y usuario inexistente con un hash. Conservar DTO, errores y bloqueo.
- [ ] Rendimiento L. Revertir el adaptador privado.

### P12 · Gestionar la sesión y la contraseña nativas

- [ ] Tras P11. `auth/web/better-auth/{session,password}`, `auth/web`, LoginLock y pruebas de contrato.
- [ ] Completar `resolve`, `end` y `changePassword`. Usar sesión firmada, límite fijo y cola por dueño. Compartir pruebas del contrato con el manual mientras exista. Sin escrituras del SDK en la base activa.
- [ ] En el arnés iniciar sesión real y probar token crudo, expiración, logout, contraseña errónea, dos cambios en carrera y un reinicio. Solo entra la nueva, la otra sesión sigue válida. Comparar contraseñas Unicode y verificar el PHC anterior.
- [ ] Rendimiento L y S. Revertir la implementación privada.

### P13 · Ensayar la conversión de cuentas · Revisión

- [ ] Tras P12. Ensayo de migración en `apps/api/test`, comprobación previa en `db`, `config` y `deploy/README.md`. El SQL de corte sigue **fuera** de `apps/api/drizzle`.
- [ ] Ensayar la [transacción de P15](checks.md) con el migrador real y preparar el secreto web exclusivo de API. Mantener la configuración anterior válida.
- [ ] Probar vacía, dos dueños, cuenta inactiva y una creada o modificada justo antes del corte. Inyectar fallo tras eliminar la columna, repetir, comparar FK y último hash. Nombre, hash o secreto incompatibles bloquean el ensayo sin mutar el original.
- [ ] Rendimiento D y L. Volver a P12, conservando el secreto en el almacén.

### P14 · Desplegar una versión que lea ambos esquemas · Revisión

- [ ] Tras P13. `auth/{web,auth.module}`, `db/{database,seed}`, `users`, herramientas de reset, fixtures, LogOnce y `F/verify-open-calorie-tracker`.
- [ ] Resolver por marca y forma del esquema en cada arranque. Aún sin migración automática de corte. Aislar lecturas de `password_hash` en el código previo. Adaptar siembra y soporte a operaciones privadas del SDK. Añadir el lector temporal de JWT web con fecha fija. Ejecutar doctor y las pruebas de P07 en ambos esquemas sin dejar sesiones residuales.
- [ ] Desplegar en ensayo con esquema antiguo y con el de P13. Verificar setup, perfil, contraseña desde cookie previa, logout y recuperación tras escrituras nuevas con esta misma imagen. Rechazar estado parcial. Acreditar imagen, Compose y variables instalados en producción según [operación](checks.md). Autorizar la preparación solo tras el simulacro.
- [ ] Rendimiento D, L, S y K. Antes del corte puede volver a P13. Guardar la imagen exacta de P14 para recuperar el servicio después del corte.

### P15 · Migrar a todos los propietarios de producción · Revisión

- [ ] Tras P14 desplegado y [autorización de corte](checks.md) documentada. SQL de corte, `db/schema.ts`, arranque y validación de configuración. Bloquear el merge si puede desplegar sin cumplir estas condiciones.
- [ ] Promover el SQL ensayado a la secuencia Drizzle, comparar con P13 y retirar la duplicación de prueba. Exigir la preparación de P14 antes de migrar una base existente. Convertir también instalaciones vacías en el primer arranque. Desde el commit de la base, solo Better Auth crea y modifica credenciales y emite sesiones.
- [ ] Antes del merge, actualizar en ensayo desde P14. Tras un cambio y un alta en copias separadas, volver a la imagen P14 sobre cada base actualizada. Verificar login, rechazo de la contraseña antigua, diario, claves y MCP. Tras desplegar, registrar la [prueba de producción](checks.md) antes de P16.
- [ ] Rendimiento D, L, S, K y M. Si aborta la transacción, P14 sigue con el esquema previo. Si confirmó, P14 sirve Better Auth sobre la base actual. Prohibido restaurar contraseñas anteriores.

### P16 · Eliminar el proveedor manual · Revisión

- [ ] Tras P15 confirmado en producción. `auth/{web,auth.module,password}`, `users`, `db/seed.ts`, fixtures y modelos afectados.
- [ ] Retirar adaptador, selector de transición, emisión de JWT web, implementación criptográfica manual y antiguas escrituras. Inyectar únicamente Better Auth en `WebProvider`. Conservar migraciones históricas, verificador de API y lector temporal sin capacidad de firmar.
- [ ] Buscar importaciones residuales y escrituras a `password_hash`. Probar instalación limpia, rechazo sin escrituras del salto sin preparar, actualización base → P14 → P16, contraseña de inactivo, cookie anterior válida y caducada, login, cambio, revocación, seed y pruebas formales sin el proveedor manual.
- [ ] Rendimiento L, S, K y M. Volver a P15 sobre la base actual, siempre con Better Auth. La espera de expiración de P31 puede transcurrir mientras se trabaja en OAuth.

### P17 · Guardar el emisor en SQLite

- [ ] Tras P16. SQL, deps de OAuth y `auth/oauth/schema`. Usar las mismas versiones del SDK que el adaptador web.
- [ ] Instalar las tablas del emisor descritas en [OAuth](oauth.md). No montar rutas ni crear cuentas reales.
- [ ] Comparar campos, FK, restricciones e índices con el esquema del SDK. En una copia migrada abrir y cerrar una sesión técnica desde el adaptador. La app anterior sigue leyendo el diario.
- [ ] Rendimiento D. Volver a imagen anterior sin borrar tablas.

### P18 · Registrar la vigencia de una conexión

- [ ] Tras P17. SQL y `auth/oauth/connections`.
- [ ] Crear intenciones, conexiones y revisión por cliente. Activar, sustituir, caducar y desconectar mediante escrituras condicionales.
- [ ] Con dos conexiones SQLite enfrentar aceptación, expiración y desconexión. Una intención se consume una vez. Al reiniciar ningún sujeto sustituido recupera permisos. Otra cuenta y otro cliente conservan acceso.
- [ ] Rendimiento D y G. Sin rutas públicas, revertir servicio y dejar tablas.

### P19 · Instanciar el emisor y su lector interno

- [ ] Tras P18. `auth/oauth/{issuer,reader}`, `config` y comando de aprovisionamiento en `apps/api`.
- [ ] Crear instancia aislada, HMAC de tokens y lector confidencial limitado al recurso. Hacer repetible el alta de entorno y verificar su estado al arrancar habilitado.
- [ ] Invocar el SDK real en proceso, reiniciar con la misma base y lector. Introspección interna funciona. Sin secreto debe fallar y ninguna URL pública de administración responde.
- [ ] Rendimiento G. Retirar lector de prueba y mantener OAuth apagado.

### P20 · Resolver los dos perfiles CIMD

- [ ] Tras P19. `auth/oauth/{clients,metadata}`.
- [ ] Aplicar lista cerrada, transporte de Node y proyección de ambos documentos de discovery. Registrar fixtures sin secretos.
- [ ] Ejecutar el laboratorio y consultar documentos públicos desde ensayo. Comparar ids y callbacks. Rechazar cruce, cambio de barra, redirección, firma caducada y replay. Ninguna ruta interna anunciada.
- [ ] Rendimiento O. Desactivar resolución de clientes.

### P21 · Unir el login con la decisión OAuth

- [ ] Tras P20. `auth/{web,oauth/consent}`.
- [ ] Consumir intención, autenticar con límite compartido y crear el sujeto técnico mediante acción privada. Guardar aprobación pendiente únicamente tras verificar decisión y callback.
- [ ] En proceso con un dueño migrado y otro registrado en Better Auth conducir rechazo y aceptación. Comprobar estado, issuer, cookie solo en memoria, cero sesiones web residuales, consulta alterada 400 y acción privada por HTTP 404.
- [ ] Rendimiento L y O. Revertir el puente, emisor aún privado.

### P22 · Probar canje, renovación y revocación

- [ ] Tras P21. `auth/oauth/{tokens,reader,connections}` y `F/formal-verify-oauth`.
- [ ] Implementar `OAuthAccess`. Activar la conexión por revisión en el primer canje válido. Validar tokens opacos y conexión antes de entregarlos y en cada uso. Añadir revocación y purga idempotente por sujeto.
- [ ] Canjear con S256 por ambos clientes. Conservar el vínculo si se abandona el código o falla el canje. Probar código duplicado, verifier falso, audiencia cruzada, refresh repetido y revocación en carrera. Tras reiniciar y reconectar, un token tardío sigue rechazado.
- [ ] Rendimiento G y O. Mantener OAuth apagado, repetir limpieza tras caída.

### P23 · Servir el protocolo en un entorno aislado

- [ ] Tras P22. `app.ts` y `auth/oauth/http`. Usar el módulo HTTP desde el bootstrap de pruebas hasta P27.
- [ ] Adaptar métodos, parsers, límites, discovery y errores al servidor Nest. Registrar solo las rutas acordadas.
- [ ] Arrancar Nest real del arnés detrás del proxy de ensayo. Enviar formulario y query duplicados, comprobar 400, métodos 405, cabeceras y callbacks de error. Ningún token en logs.
- [ ] Rendimiento O. Desmontar el adaptador HTTP.

### P24 · Administrar conexiones · Revisión

- [ ] Tras P23. `auth/oauth/connections`, `settings/settings.module.ts`, `W/{app/api,components}`, tipos shared y receta de Settings.
- [ ] Mostrar en Settings cliente, permisos, fecha y botón de desconexión incluso si se apaga OAuth. Usar `OAuthAccess.disconnect(owner, grantId)`. Ocultar la sección vacía cuando está apagado.
- [ ] Con dos conexiones de prueba revocar una dos veces y recargar. Desaparece solo esa, el otro cliente sigue leyendo. Repetir un DELETE de una conexión reemplazada conserva la nueva. Integraciones y otro dueño no pueden revocarla.
- [ ] Rendimiento G y S. Conservar vía de revocación de operaciones si vuelve la UI anterior.

### P25 · Leer comidas por MCP delegado

- [ ] Tras P23. `auth/policy`, `mcp` y prueba de transporte aislada.
- [ ] Crear `/mcp` de lectura con desafío 401 y esquemas OAuth. Resolver el token con `OAuthAccess.resolve` y comprobar los permisos del `OAuthActor` al listar y ejecutar `get_meals` y `get_food_entry`. Reutilizar servicios con dueño y filtro de salida.
- [ ] Enviar initialize, list y call por HTTP. Solo comida propia en la zona pedida. Invocar escritura oculta falla sin cambios. Repetir matriz completa de `/v1/mcp`.
- [ ] Rendimiento M y G. Desmontar el transporte nuevo.

### P26 · Añadir una comida una sola vez

- [ ] Tras P25. `mcp`, `auth/policy`, `food-entries`, `serving-sizes`, `db/insert-once.ts` y LogOnce.
- [ ] Añadir `log_food` delegado con UUID obligatorio, permiso explícito y lote condicional compartiendo las invariantes del diario. Mantener lectura por defecto.
- [ ] Ejecutar doble envío concurrente con otra porción, respuesta perdida, borrado y revocación. Un id, una porción, cero resurrecciones. Confirmar por diario y catálogo. Cliente previo admite omitir UUID.
- [ ] Rendimiento M y B. Deshabilitar escritura.

### P27 · Mostrar consentimiento y conectar rutas · Revisión

- [ ] Tras P24 y P26. `auth/oauth/http`, formulario `/connect`, `auth.module.ts`, `mcp.module.ts` y configuración.
- [ ] Registrar el conjunto completo según modo. Renderizar permisos, reducción, aceptar y cancelar. Configuración por defecto apagada.
- [ ] En Chromium y Nest probar CSRF, volver atrás, pestañas simultáneas, denegar, reducir y aceptar. Confirmar 404 apagado, lectura sin escritura y alta completa sin cookie web del emisor.
- [ ] Rendimiento S y O. Apagar OAuth, mantener administración.

### P28 · Preparar ensayo HTTPS y recuperación · Revisión

- [ ] Tras P27. Compose, ejemplos, `deploy/README.md`, recetas de OAuth y recuperación.
- [ ] Habilitar configuración por entorno, origen canónico, secretos independientes, límites y observabilidad sin datos sensibles. Producción sigue apagada.
- [ ] Desplegar solo en ensayo autorizado. Hacer el simulacro de [recuperación](checks.md), comprobar las cuentas nuevas y migradas en Better Auth, 401 desde fuera por 443, rotación y cierre inmediato. Sin tráfico real de usuarios.
- [ ] Rendimiento D y O. Volver a `off` y conservar administración.

### P29 · Aceptar Claude web · Revisión

- [ ] Tras P28. Receta Claude en `F/verify-open-calorie-tracker/features` y guía de conexión.
- [ ] Documentar el conector personalizado con URL pública de ensayo y CIMD de Claude. Probar una cuenta migrada y una nueva en Better Auth.
- [ ] Ejecutar la [matriz alojada](checks.md) desde Claude. Probar cancelación, lectura reducida, nueva vinculación para alta, refresh, desconexión y reconexión. Adjuntar evidencia saneada.
- [ ] Rendimiento O y B. Quitar el conector de prueba y revocar su conexión.

### P30 · Aceptar ChatGPT web · Revisión

- [ ] Tras P28. Receta ChatGPT y guía de conexión en archivos distintos de P29.
- [ ] Documentar cliente CIMD, panel de callback e instalación privada en el espacio elegible.
- [ ] Ejecutar la [matriz alojada](checks.md) desde ChatGPT. Confirmar `iss`, aserción, respuesta a desafío, lectura reducida, nueva vinculación para alta confirmada, refresh y revocación con cuenta migrada y nueva en Better Auth.
- [ ] Rendimiento O y B. Quitar instalación de prueba y revocar su conexión.

### P31 · Retirar la lectura de JWT web · Revisión

- [ ] Tras P16, P29 y P30. `auth/{web,access-token.guard}`, configuración y pruebas de sesión. Exigir el [fin de la ventana](checks.md) en todos los destinos atendidos.
- [ ] Eliminar lector temporal, cambio de contraseña transitorio y dependencias exclusivas de compatibilidad. Conservar la marca de migración para auditoría y recuperación. Todo JWT sin `scope` se rechaza. Eliminar el código de transición sin tocar las migraciones aplicadas.
- [ ] Con reloj controlado probar el último segundo válido en la versión anterior. En la nueva rechazar JWT web incluso con firma válida y vencimiento futuro. Probar una sesión Better Auth existente, login, una clave y su JWT de API, ambos MCP y ambas conexiones.
- [ ] Rendimiento S, K y M. Volver a la última imagen compatible con la misma fecha ya vencida. Ningún JWT web revive.

### P32 · Acreditar producción y borrar el plan y el ADR 0005 · Revisión

- [ ] Tras P31 desplegado. PR exclusivamente documental. **Bloquear el cierre** si falta una condición de [aceptación final](checks.md). Adjuntar en el cuerpo del PR la revisión desplegada, prueba agregada del uso real de Better Auth y evidencia de cada combinación de cliente y cuenta. Un PR verde por sí solo no acredita la migración.
- [ ] En ensayo con los dos conectores activos, cambiar contraseña y reiniciar. Verificar datos, sesiones, claves, JWT de API y accesos delegados. Revocar un cliente y comprobar el otro. Repetir `append → read → off`. Habilitar OAuth en producción solo con autorización operativa independiente.
- [ ] Rendimiento L, K, M, S, O, G, B y D. Ejecutar las sondas antes de retirar el plan y adjuntar sus resultados al PR. Conservar pruebas ejecutables de permisos, migración y revocación. El código pasa a ser la fuente de verdad. Limitar `README.md` y `deploy/README.md` a uso, configuración y recuperación.
- [ ] Eliminar `docs/adr/0005-authentication-and-authorization.md` y los cuatro archivos de `docs/plans/auth/` (`README.md`, `oauth.md`, `checks.md` y `lab.md`). Retirar sus enlaces sin afectar a otros ADR ni a otros planes.
- [ ] En el commit final, comprobar que `git ls-files -- docs/adr/0005-authentication-and-authorization.md docs/plans/auth/` no devuelve archivos y que `git grep -nE '0005-authentication-and-authorization|ADR 0005|plans/auth/'` no encuentra referencias. Validar los enlaces relativos restantes y repetir las verificaciones del repositorio sin los documentos temporales.
