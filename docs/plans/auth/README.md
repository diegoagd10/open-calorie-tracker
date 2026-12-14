# Migrar el acceso de OCT sin interrumpir las integraciones

Al acabar estarán disponibles los proveedores web manual y Better Auth, la autorización común y dos conectores OAuth con PKCE para Claude y ChatGPT. El operador podrá elegir el proveedor, conectar los clientes y revocar cada uno. Las claves y los JWT existentes conservarán su contrato. Este PR solo documenta el trabajo. Las casillas de implementación están pendientes.

[Arquitectura y contratos](../../adr/0005-authentication-and-authorization.md) · [OAuth y herramientas](oauth.md) · [Verificación y reversión](checks.md) · [Laboratorio](lab.md)

## Orden y dependencias

Integrar P01 a P28 en orden numérico. Solo P01 y P02 pueden arrancar hoy en paralelo desde `origin/main`. Cada flecha exige que la anterior esté integrada. Las ramas que convergen pueden trabajarse por separado después de su punto común. Abrir cada PR sobre main actualizado y repetir la verificación con el resultado integrado.

```text
P01 → P03 → P04 → P05 → P06
P02 + P06 → P07 → P08 → P09
P09 → P10 → P11 → P12 → P13
P09 → P14 → P15 → P16 → P17
P13 + P17 → P18 → P19 → P20
P20 → P21
P20 → P22 → P23
P21 + P23 → P24 → P25
P25 → P26
P25 → P27
P26 + P27 → P28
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
- [ ] Implementar `WebProvider` manual. La reserva de intentos queda en OCT. Un solo flujo para alta, login, comprobación de contraseña y actualización condicional del PHC.
- [ ] Adaptar LoginLock y probar proveedor ficticio, altas simultáneas y doble cambio de contraseña. Conducir cinco fallos, desbloqueo, login y cambio. Solo la nueva contraseña entra. Conservar sesiones.
- [ ] Rendimiento L. Revertir extracción, los hashes siguen legibles.

### P07 · Resolver y cerrar sesiones desde Nest

- [ ] Tras P06 y P02. `auth/{auth.controller,auth.service,web}` y `packages/shared/src/auth.ts`.
- [ ] Añadir `GET /v1/session` y `POST /v1/logout` sin cambiar setup o login existentes.
- [ ] Cubrir tres estados, repetición y caché. Consultar una base vacía, una con usuario, un JWT de API y una sesión web. Solo la última autentica. Logout repetido da 204.
- [ ] Rendimiento S. Volver a la API previa mientras Next aún usa setup.

### P08 · Hacer opaca la cookie en Next · Revisión

- [ ] Tras P07. `W/{proxy.ts,lib/session.ts,clients,app/api}`, fixtures web y arnés.
- [ ] Eliminar decode y verificación local. Una consulta de sesión por navegación, cierre remoto y borrado local. Conservar las variables del despliegue hasta P13. P07 ya debe estar desplegado y responder antes de actualizar Next.
- [ ] Probar token opaco, Strict, redirección y API caída. Navegar registro, login, diario, logout y atrás. No se ve diario privado ni bucles. Forzar fallo al cerrar y comprobar cookie ausente y aviso.
- [ ] Rendimiento S. Revertir Next con proveedor manual.

### P09 · Preparar recuperación antes de crear estado nuevo · Revisión

- [ ] Tras P08. `deploy/{README.md,calorie-deploy}`, pruebas del despliegue y configuración de recuperación.
- [ ] Añadir el bloqueo de restauración de [operación](checks.md). Antes de desplegar P10 o P14 verificar versión y simulacro del ejecutable instalado en `~/bin/calorie-deploy` en cada destino. Integrar P09 no lo instala. Retener deploy automático o diferir esos merges hasta acreditar la instalación autorizada.
- [ ] En copia aislada fallar salud con esquema idéntico, distinto e interrupción durante restauración. Verificar retorno a la imagen correcta o mantenimiento sin tráfico hasta sanear la copia.
- [ ] Rendimiento D. Si falla, conservar versión anterior y bloquear activación.

### P10 · Invalidar sesiones de un modo anterior

- [ ] Tras P09. SQL, `auth/web` y `config`.
- [ ] Crear `web_auth_state` y validar época manual. Permitir únicamente manual en producción en este paso.
- [ ] Migrar copia con JWT de main y clave. Probar reinicio, dos arranques y cambio simulado de época. Sesión vieja 401 tras cambio, JWT de API y clave siguen funcionando.
- [ ] Rendimiento D y S. Mantener tabla. Fijar aquí el mínimo de rollback cuando cambie la época.

### P11 · Proyectar la cuenta para Better Auth

- [ ] Tras P10. Deps de Better Auth solo en API, SQL, `auth/web/better-auth`.
- [ ] Fijar SDK, adaptador Drizzle, vistas de lectura y tablas web. Probar la instancia en el arnés, sin seleccionarla en el arranque.
- [ ] Migrar vacía y poblada, validar claves foráneas, nombres de 1 y 32, login, credencial firmada y rechazo de token crudo. Comparar ids, PHC y claves con la copia anterior.
- [ ] Rendimiento D y L. Dejar esquema aditivo y volver al binario anterior.

### P12 · Permitir seleccionar Better Auth · Revisión

- [ ] Tras P11. `auth/{web,auth.module}`, `config`, fixtures y `F/verify-open-calorie-tracker`.
- [ ] Conectar la fábrica. Activación explícita con secreto distinto. Cerrar sesiones remotas y adaptar doctor para no acumular sesiones. Sustituir JWT fabricados por login real en casos de éxito de fixtures web y LogOnce. Conservar los de rechazo y compatibilidad.
- [ ] Misma suite y LoginLock en ambos modos. En la misma base alternar manual → Better Auth → manual. Cambiar contraseña en medio. Conservar perfil, diario, claves y JWT de API. Rechazar ambas sesiones desplazadas.
- [ ] Rendimiento L y S. Retornar a manual con época nueva.

### P13 · Distribuir el selector web · Revisión

- [ ] Tras P12. `docker-compose*.yml`, ejemplos de entorno, `deploy/README.md` y deps de web si ya no usa `jose`.
- [ ] Llevar selector y secreto solo a API. Retirar secretos JWT de Next después de verificar todos sus consumidores. Mantener manual por defecto.
- [ ] Arrancar ambos perfiles en Docker con datos anteriores, probar registro y logout. Configuración inválida impide el arranque. Inspeccionar solo nombres de variables de web.
- [ ] Rendimiento D y S. Retornar a manual antes de revertir Compose.

### P14 · Guardar el emisor en SQLite

- [ ] Tras P09. SQL, deps de OAuth y `auth/oauth/schema`. Coordinar numeración y lockfile con P11 al integrar.
- [ ] Instalar las tablas del emisor descritas en [OAuth](oauth.md). No montar rutas ni crear cuentas reales.
- [ ] Comparar campos, FK, restricciones e índices con el esquema del SDK. En una copia migrada abrir y cerrar una sesión técnica desde el adaptador. La app anterior sigue leyendo el diario.
- [ ] Rendimiento D. Volver a imagen anterior sin borrar tablas.

### P15 · Registrar la vigencia de una conexión

- [ ] Tras P14. SQL y `auth/oauth/connections`.
- [ ] Crear intenciones, conexiones y revisión por cliente. Activar, sustituir, caducar y desconectar mediante escrituras condicionales.
- [ ] Con dos conexiones SQLite enfrentar aceptación, expiración y desconexión. Una intención se consume una vez. Al reiniciar ningún sujeto sustituido recupera permisos. Otra cuenta y otro cliente conservan acceso.
- [ ] Rendimiento D y G. Sin rutas públicas, revertir servicio y dejar tablas.

### P16 · Instanciar el emisor y su lector interno

- [ ] Tras P15. `auth/oauth/{issuer,reader}`, `config` y comando de aprovisionamiento en `apps/api`.
- [ ] Crear instancia aislada, HMAC de tokens y lector confidencial limitado al recurso. Hacer repetible el alta de entorno y verificar su estado al arrancar habilitado.
- [ ] Invocar el SDK real en proceso, reiniciar con la misma base y lector. Introspección interna funciona. Sin secreto debe fallar y ninguna URL pública de administración responde.
- [ ] Rendimiento G. Retirar lector de prueba y mantener OAuth apagado.

### P17 · Resolver los dos perfiles CIMD

- [ ] Tras P16. `auth/oauth/{clients,metadata}`.
- [ ] Aplicar lista cerrada, transporte de Node y proyección de ambos documentos de discovery. Registrar fixtures sin secretos.
- [ ] Ejecutar el laboratorio y consultar documentos públicos desde ensayo. Comparar ids y callbacks. Rechazar cruce, cambio de barra, redirección, firma caducada y replay. Ninguna ruta interna anunciada.
- [ ] Rendimiento O. Desactivar resolución de clientes.

### P18 · Unir el login con la decisión OAuth

- [ ] Tras P13 y P17. `auth/{web,oauth/consent}`.
- [ ] Consumir intención, autenticar con límite compartido y crear el sujeto técnico mediante acción privada. Guardar aprobación pendiente únicamente tras verificar decisión y callback.
- [ ] En proceso con ambos proveedores conducir rechazo y aceptación. Comprobar estado, issuer, cookie solo en memoria, cero sesiones web residuales, consulta alterada 400 y acción privada por HTTP 404.
- [ ] Rendimiento L y O. Revertir el puente, emisor aún privado.

### P19 · Probar canje, renovación y revocación

- [ ] Tras P18. `auth/oauth/{tokens,reader,connections}` y `F/formal-verify-oauth`.
- [ ] Implementar `OAuthAccess`. Activar la conexión por revisión en el primer canje válido. Validar tokens opacos y conexión antes de entregarlos y en cada uso. Añadir revocación y purga idempotente por sujeto.
- [ ] Canjear con S256 por ambos clientes. Conservar el vínculo si se abandona el código o falla el canje. Probar código duplicado, verifier falso, audiencia cruzada, refresh repetido y revocación en carrera. Tras reiniciar y reconectar, un token tardío sigue rechazado.
- [ ] Rendimiento G y O. Mantener OAuth apagado, repetir limpieza tras caída.

### P20 · Servir el protocolo en un entorno aislado

- [ ] Tras P19. `app.ts` y `auth/oauth/http`. Usar el módulo HTTP desde el bootstrap de pruebas hasta P24.
- [ ] Adaptar métodos, parsers, límites, discovery y errores al servidor Nest. Registrar solo las rutas acordadas.
- [ ] Arrancar Nest real del arnés detrás del proxy de ensayo. Enviar formulario y query duplicados, comprobar 400, métodos 405, cabeceras y callbacks de error. Ningún token en logs.
- [ ] Rendimiento O. Desmontar el adaptador HTTP.

### P21 · Administrar conexiones · Revisión

- [ ] Tras P20. `auth/oauth/connections`, `settings/settings.module.ts`, `W/{app/api,components}`, tipos shared y receta de Settings.
- [ ] Mostrar en Settings cliente, permisos, fecha y botón de desconexión incluso si se apaga OAuth. Usar `OAuthAccess.disconnect(owner, grantId)`. Ocultar la sección vacía cuando está apagado.
- [ ] Con dos conexiones de prueba revocar una dos veces y recargar. Desaparece solo esa, el otro cliente sigue leyendo. Repetir un DELETE de una conexión reemplazada conserva la nueva. Integraciones y otro dueño no pueden revocarla.
- [ ] Rendimiento G y S. Conservar vía de revocación de operaciones si vuelve la UI anterior.

### P22 · Leer comidas por MCP delegado

- [ ] Tras P20. `auth/policy`, `mcp` y prueba de transporte aislada.
- [ ] Crear `/mcp` de lectura con desafío 401 y esquemas OAuth. Resolver el token con `OAuthAccess.resolve` y comprobar los permisos del `OAuthActor` al listar y ejecutar `get_meals` y `get_food_entry`. Reutilizar servicios con dueño y filtro de salida.
- [ ] Enviar initialize, list y call por HTTP. Solo comida propia en la zona pedida. Invocar escritura oculta falla sin cambios. Repetir matriz completa de `/v1/mcp`.
- [ ] Rendimiento M y G. Desmontar el transporte nuevo.

### P23 · Añadir una comida una sola vez

- [ ] Tras P22. `mcp`, `auth/policy`, `food-entries`, `serving-sizes`, `db/insert-once.ts` y LogOnce.
- [ ] Añadir `log_food` delegado con UUID obligatorio, permiso explícito y lote condicional compartiendo las invariantes del diario. Mantener lectura por defecto.
- [ ] Ejecutar doble envío concurrente con otra porción, respuesta perdida, borrado y revocación. Un id, una porción, cero resurrecciones. Confirmar por diario y catálogo. Cliente previo admite omitir UUID.
- [ ] Rendimiento M y B. Deshabilitar escritura.

### P24 · Mostrar consentimiento y conectar rutas · Revisión

- [ ] Tras P21 y P23. `auth/oauth/http`, formulario `/connect`, `auth.module.ts`, `mcp.module.ts` y configuración.
- [ ] Registrar el conjunto completo según modo. Renderizar permisos, reducción, aceptar y cancelar. Configuración por defecto apagada.
- [ ] En Chromium y Nest probar CSRF, volver atrás, pestañas simultáneas, denegar, reducir y aceptar. Confirmar 404 apagado, lectura sin escritura y alta completa sin cookie web del emisor.
- [ ] Rendimiento S y O. Apagar OAuth, mantener administración.

### P25 · Preparar ensayo HTTPS y recuperación · Revisión

- [ ] Tras P24. Compose, ejemplos, `deploy/README.md`, recetas de OAuth y recuperación.
- [ ] Habilitar configuración por entorno, origen canónico, secretos independientes, límites y observabilidad sin datos sensibles. Producción sigue apagada.
- [ ] Desplegar solo en ensayo autorizado. Hacer el simulacro de [recuperación](checks.md), comprobar los dos modos web, 401 desde fuera por 443, rotación y cierre inmediato. Sin tráfico real de usuarios.
- [ ] Rendimiento D y O. Volver a `off` y conservar administración.

### P26 · Aceptar Claude web · Revisión

- [ ] Tras P25. Receta Claude en `F/verify-open-calorie-tracker/features` y guía de conexión.
- [ ] Documentar el conector personalizado con URL pública de ensayo y CIMD de Claude. Dejar prueba de ambos proveedores web.
- [ ] Ejecutar la [matriz alojada](checks.md) desde Claude. Probar cancelación, lectura reducida, nueva vinculación para alta, refresh, desconexión y reconexión. Adjuntar evidencia saneada.
- [ ] Rendimiento O y B. Quitar el conector de prueba y revocar su conexión.

### P27 · Aceptar ChatGPT web · Revisión

- [ ] Tras P25. Receta ChatGPT y guía de conexión en archivos distintos de P26.
- [ ] Documentar cliente CIMD, panel de callback e instalación privada en el espacio elegible.
- [ ] Ejecutar la [matriz alojada](checks.md) desde ChatGPT. Confirmar `iss`, aserción, respuesta a desafío, lectura reducida, nueva vinculación para alta confirmada, refresh y revocación en ambos modos.
- [ ] Rendimiento O y B. Quitar instalación de prueba y revocar su conexión.

### P28 · Verificar el resultado y eliminar el plan y el ADR 0005 · Revisión

- [ ] Tras P26 y P27. Registrar en el cuerpo del PR de cierre la matriz de las cuatro combinaciones de proveedor y cliente, con enlaces a la evidencia de cada una. Si falla una celda, detener el cierre y la activación.
- [ ] En ensayo final mantener ambos conectores activos, cambiar de proveedor y volver. Conservar sus accesos, claves, JWT de API, datos y PHC. Revocar uno y comprobar el otro. Repetir `append → read → off`.
- [ ] Rendimiento L, K, M, S, O, G, B y D. Ejecutar las sondas de `checks.md` antes de retirar el plan y adjuntar los resultados al PR. La activación en producción requiere una decisión explícita del operador.
- [ ] Confirmar que las pruebas automatizadas cubren los contratos de acceso, permisos y revocación. Al terminar, **el código es la fuente de verdad del comportamiento**. Limitar `README.md` y `deploy/README.md` a instrucciones de uso, configuración y recuperación. Evitar duplicar la arquitectura o los contratos.
- [ ] Eliminar `docs/adr/0005-authentication-and-authorization.md` y los cuatro archivos de `docs/plans/auth/` (`README.md`, `oauth.md`, `checks.md` y `lab.md`). Retirar los enlaces a esos documentos sin afectar a otros ADR ni a otros planes.
- [ ] En el commit final, comprobar que `git ls-files -- docs/adr/0005-authentication-and-authorization.md docs/plans/auth/` no devuelve archivos y que `git grep -nE '0005-authentication-and-authorization|ADR 0005|plans/auth/'` no encuentra referencias. Validar los enlaces relativos restantes y repetir las verificaciones del repositorio sin los documentos temporales.
