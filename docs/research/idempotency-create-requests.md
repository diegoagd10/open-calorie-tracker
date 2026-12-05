# Evitar registros duplicados en los "crear": qué hace la industria y qué conviene aquí

Investigación del 5 de diciembre de 2026. Pregunta: cómo evitan las aplicaciones reales los registros duplicados cuando el usuario hace doble clic en "crear" o un cliente reintenta un POST cuya respuesta se perdió, y si una clave de idempotencia generada por el cliente es excesiva para una app pequeña de un solo servidor.

Convención: lo que lleva enlace está sacado de la fuente enlazada. Lo marcado **[Inferencia]** es razonamiento mío, no un hecho de una fuente.

## TL;DR: veredicto para esta app

- **Mantén una clave de idempotencia por diálogo (`requestId`) y la restricción única `(userId, requestId)`.** En esta app un registro idéntico puede ser legítimo (dos vasos de agua iguales seguidos, la misma comida dos veces). Por eso ni el payload ni el tiempo distinguen un reintento de una segunda entrada real. Solo lo distingue un identificador que diga "esta es la misma intención". AWS da exactamente este argumento ([AWS Builders' Library](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)).
- **El middleware de ventana de ~1 s por userId (+IP) es la opción más débil de las evaluadas.** Bloquea el segundo vaso de agua legítimo si cae dentro de la ventana. Y no ataja el caso que sí importa: respuesta perdida y reintento manual varios segundos después. Ni siquiera SQS FIFO, el ejemplo documentado más cercano, deduplica solo por tiempo: usa un ID o un hash del cuerpo, y AWS documenta que su ventana falla si el reintento llega tarde ([SQS SendMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html)).
- **El usuario tiene razón en parte.** El doble clic se resuelve con el botón deshabilitado mientras la petición está pendiente. El ejemplo de Google no cuenta porque crear una cuenta tiene clave natural (el nombre de usuario único) y un login es naturalmente idempotente. Además, Google sí usa `request_id` en sus APIs donde no hay clave natural ([AIP-155](https://google.aip.dev/155)). No encontré datos públicos de _con qué frecuencia_ ocurren los duplicados (ver §5). Eso es una laguna real, no un argumento a favor de ninguna postura.
- **El cliente MCP inclina la balanza.** El spec de MCP pide timeouts en todas las peticiones y admite que una cancelación llegue cuando el servidor ya terminó ([MCP lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle), [MCP cancellation](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation)). Un agente que vuelve a llamar a `log_food` tras un timeout es exactamente "respuesta perdida y reintento", y el botón deshabilitado ahí no existe.
- **Lo que sí es discutible es `attempt` ("gana la última pulsación").** La práctica estándar (Stripe, IETF, AWS, Square) es "gana la primera escritura": la misma clave con otro payload es un error (422 o de validación). `attempt` es una decisión de producto defendible (el usuario corrige valores tras un fallo), pero no es lo habitual, y cuesta una columna más y un modelo TLA+ más complejo. Esconderlo detrás de un helper compartido o de una cabecera es razonable. Quitarlo también lo es, si se acepta que una corrección tras un fallo se haga con edición.

## 1. Práctica de la industria con claves de idempotencia

**Stripe.** Todos los `POST` de la API v1 aceptan la cabecera `Idempotency-Key`. Stripe guarda el código y el cuerpo de la primera respuesta con esa clave una vez que el endpoint empieza a ejecutarse, y los reintentos devuelven esa respuesta guardada, incluidos los `500`. Las claves se pueden purgar a partir de 24 horas, y la misma clave con parámetros distintos da error ([Stripe: Idempotent requests](https://docs.stripe.com/api/idempotent_requests)). En la guía de errores, Stripe pide usar claves en _todos_ los `POST` de v1. También recomienda derivar la clave de un objeto del usuario, como el ID de un carrito, como forma sencilla de protegerse contra envíos dobles. Sus SDK pueden generar la clave y reintentar solos. La API v2 usa una ventana de 30 días ([Stripe: Advanced error handling](https://docs.stripe.com/error-low-level)). En Stripe, el reintento tras un error de red está pensado para "no sé si se ejecutó": "Restoring connectivity doesn't tell you whether the original request succeeded" ([misma fuente](https://docs.stripe.com/error-low-level)).

**Borrador IETF "The Idempotency-Key HTTP Header Field".** Es documento del grupo de trabajo httpapi. Versión -09, actualizada el 2026-11-21 y vigente hasta el 2027-05-25. Estado IESG "I-D Exists": todavía no es RFC ni está en evaluación de la IESG ([datatracker](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)). Sus reglas:

- La clave es opaca, la genera el cliente, debe ser única y no debe reutilizarse con otro payload. Se recomiendan UUID.
- El servidor puede guardar una huella (_fingerprint_) del payload. Si la huella no coincide, responde `422`.
- Si falta la cabecera en una operación que la exige, `400`. Si llega un reintento mientras el original sigue en proceso, `409`.
- Si el original ya terminó, se responde de forma coherente con la intención original.
- La política de expiración debe documentarse. En -09 es un SHOULD, relajado desde el MUST de -08.
- El enfoque está en hacer tolerantes a fallos los métodos no idempotentes, como `POST` y `PATCH` ([datatracker](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)).

**AWS Builders' Library.** El llamante envía un _client request token_, que el servicio asocia a su identidad. Si el llamante no lo envía, el SDK o la CLI lo generan y lo reutilizan en los reintentos. Guardar el token y aplicar el cambio deben ocurrir de forma atómica. El argumento clave para este caso: deduplicar por parámetros o por momento de llegada puede malinterpretar la intención, porque dos peticiones idénticas para lanzar instancias EC2 pueden ser deliberadas. El mismo token con otros parámetros da error de validación. Un reintento devuelve una respuesta "semánticamente equivalente", no un "ya existe". Los tokens no se guardan para siempre ([AWS: Making retries safe with idempotent APIs](https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/)).

**Otros:**

- **PayPal** (`PayPal-Request-Id`): no todas las APIs lo admiten. La retención depende de cada API. Reutilizar el ID devuelve el estado más reciente de la petición original. Sin cabecera, la petición se trata como nueva y puede duplicarse ([PayPal: Idempotency](https://developer.paypal.com/api/rest/reference/idempotency/)).
- **Square:** clave única, UUID recomendado. La misma clave con la misma petición devuelve la primera respuesta. Con otra petición, error, aunque "might vary depending on the API" ([Square: Idempotency](https://developer.squareup.com/docs/build-basics/common-api-patterns/idempotency)).
- **Adyen** (`idempotency-key` en `POST`): la clave es válida de 7 a 14 días. Un duplicado concurrente recibe `422` o `409` con el código 704 ([Adyen: API idempotency](https://docs.adyen.com/development-resources/api-idempotency)).
- **GitHub REST:** su guía de buenas prácticas no documenta claves de idempotencia ni cómo evitar duplicados al reintentar un `POST`. Solo pide espaciar las peticiones mutantes y reintentar con backoff ([GitHub: Best practices](https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api)).

**¿Solo dinero, o todo?** Los proveedores que más lo documentan son de pagos, pero Stripe lo aplica a _todos_ los `POST`, crear un cliente incluido. AWS lo usa para EC2. Google lo define como patrón general para cualquier método en AIP-155. **[Inferencia]** Lo que decide no es el dinero, sino dos cosas: que el duplicado haga daño y que no haya clave natural. GitHub muestra que muchas APIs públicas grandes no lo ofrecen y viven con ello.

## 2. Por qué el ejemplo de Google (crear cuenta, iniciar sesión) no cuenta

- **Crear una cuenta tiene clave natural.** El nombre de usuario o el correo es único, y un segundo intento choca con la restricción. Google lo formaliza en AIP-133: en el plano de gestión, las APIs _deben_ dejar que el usuario fije el ID del recurso al crearlo, y un create que duplicaría un nombre de recurso _debe_ fallar con `ALREADY_EXISTS` ([AIP-133](https://google.aip.dev/133)). Según su justificación, sin ID fijado por el usuario el cliente no puede encontrar el recurso a menos que guarde el identificador localmente. **[Inferencia]** Con un ID propio, el cliente puede buscar el recurso tras un timeout en vez de crear otro.
- **Iniciar sesión es naturalmente idempotente en lo que al usuario le importa.** Dos logins crean dos sesiones, y ninguna sobra de forma visible. **[Inferencia]** No encontré una fuente primaria de Google que lo diga. Es una observación de diseño.
- **Donde no hay clave natural, Google usa una clave de cliente.** AIP-155 define un campo opcional `request_id` (con forma de UUID) en los mensajes de petición, incluidos los métodos estándar. Si el servidor detecta un duplicado, debe devolver la respuesta de la petición original. El AIP lo dice sin rodeos: "This request is only idempotent if a `request_id` is provided" ([AIP-155](https://google.aip.dev/155)). AIP-155 no fija una ventana de retención ni dice qué hacer si llega el mismo ID con otro payload ([misma fuente](https://google.aip.dev/155)). La antigua "API Design Guide" de Google en cloud.google.com redirige hoy a los AIP (comprobado: `cloud.google.com/apis/design/design_patterns` → `google.aip.dev/general`).
- **Mecánica de la clave natural en SQL.** En SQLite, UPSERT solo actúa sobre restricciones de unicidad (UNIQUE, PRIMARY KEY o índice único). `DO UPDATE` admite un `WHERE` que, si es falso, convierte la actualización en no-op. Existe desde la 3.24.0 ([SQLite UPSERT](https://www.sqlite.org/lang_upsert.html)). Eso es exactamente lo que hacen `setWhere: lt(attempt, …)` en comidas y agua y el upsert de peso. En PostgreSQL, `ON CONFLICT DO UPDATE` garantiza un resultado atómico de INSERT o UPDATE incluso con alta concurrencia ([PostgreSQL INSERT](https://www.postgresql.org/docs/current/sql-insert.html)).
- **Aplicado aquí.** El peso tiene clave natural (`userId, date`), por eso no necesita clave de petición. Comidas y agua no la tienen: dos entradas idénticas el mismo día son válidas. **[Inferencia]** Por eso el ejemplo de Google habla del peso, no de comidas y agua.

## 3. Defensas solo en el cliente

**Lo que cubren:**

- **Spec HTML.** El algoritmo de envío de formularios tiene dos banderas de reentrada, _firing submission events_ y _constructing entry list_. Además, al planificar una navegación nueva se elimina la navegación planificada anterior del formulario ([HTML Standard, form submission](https://html.spec.whatwg.org/multipage/form-control-infrastructure.html)). **[Inferencia]** Estas banderas evitan reentradas _durante_ el despacho del evento `submit`, no dos clics separados por milisegundos que generen dos `fetch`. Y cancelar en el cliente una navegación ya enviada no deshace lo que el servidor ya recibió.
- **React 19.** `useFormStatus` expone `pending`, y la documentación muestra `disabled={status.pending}` para impedir pulsaciones mientras el formulario se envía ([react.dev: useFormStatus](https://react.dev/reference/react-dom/hooks/useFormStatus)). `useActionState` devuelve `isPending` y _encola_ las llamadas sucesivas en lugar de descartarlas. Cuatro clics hacen cuatro acciones. Además, abortar la petición de red "doesn't undo the server-side change" ([react.dev: useActionState](https://react.dev/reference/react/useActionState)). Es decir: React reduce el doble clic si deshabilitas el botón, pero no deduplica por sí solo.
- **Post/Redirect/Get.** Responder al POST con un 303 hace que recargar repita solo el GET. Wikipedia señala que no cubre todos los casos, por ejemplo una recarga antes de que termine el envío original ([Wikipedia: Post/Redirect/Get](https://en.wikipedia.org/wiki/Post/Redirect/Get), fuente secundaria). Esta app usa `fetch` desde diálogos y no envíos de formulario nativos, así que PRG no aplica directamente. **[Inferencia]**

**Lo que no cubren:**

- **Respuesta perdida y reintento manual.** El servidor guardó, pero el cliente ve `failed`, rehabilita el botón y el usuario pulsa otra vez. `sendRequest` en `apps/web/src/components/requests.ts` devuelve `failed` ante cualquier excepción de red o estado no-2xx (por ejemplo un 502 o 504 de un proxy). Es exactamente este caso.
- **Reintentos de la capa de red.** Chromium reenvía _cualquier_ método, POST incluido, ante `ERR_CONNECTION_RESET`, `ERR_CONNECTION_CLOSED`, `ERR_EMPTY_RESPONSE` y similares. Lo hace solo si la conexión era una keep-alive reutilizada y aún no llegó respuesta: `ShouldResendRequest()` no mira el método ([Chromium `http_network_transaction.cc`](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/net/http/http_network_transaction.cc), funciones `HandleIOError` y `ShouldResendRequest`, rama main leída hoy). **[Inferencia]** Si el servidor procesó el POST y cerró la conexión antes de responder, ese reenvío automático duplica, y ningún botón deshabilitado lo ve. Esa misma rama también reintenta ante un `408` en una conexión HTTP/1 reutilizada.
- **HTTP/2.** RFC 9113 §8.7 permite reintentar automáticamente incluso métodos no idempotentes cuando el servidor garantiza que no los procesó (streams por encima del último ID de `GOAWAY`, o `REFUSED_STREAM`) ([RFC 9113](https://www.rfc-editor.org/rfc/rfc9113.html)). Esos reintentos son seguros por diseño y no causan duplicados.
- **Redes móviles inestables.** No encontré fuente primaria con datos. **[Inferencia]** Son el caso típico de "la petición llegó y la respuesta no".
- **Agentes y clientes MCP.** No tienen botón. Ver §5.

## 4. Deduplicación por ventana de tiempo

**Dónde se usa (documentado), y siempre con un ID:**

- **AWS SQS FIFO.** Tiene un intervalo de deduplicación de 5 minutos por `MessageDeduplicationId`. Si no hay ID explícito y la cola tiene `ContentBasedDeduplication`, el ID es un SHA-256 del cuerpo. En ese modo, dos mensajes de contenido idéntico dentro de la ventana _se tratan como duplicados y solo se entrega uno_. Y si el acuse se pierde y el mensaje se reenvía tras la ventana, SQS no detecta el duplicado ([SQS SendMessage](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html), [SQS exactly-once](https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html)).
- **Productor idempotente de Kafka.** No usa tiempo, sino un ID de productor y un número de secuencia: el broker asigna un ID a cada productor y descarta los reenvíos por secuencia, con "an idempotent delivery option which guarantees that resending will not result in duplicate entries" ([Kafka Design](https://kafka.apache.org/44/design/design/)). `enable.idempotence` vale `true` por defecto si no hay configuración en conflicto ([Kafka 3.5 producer configs](https://kafka.apache.org/35/generated/producer_config.html)). La garantía se limita a la sesión del productor ([Javadoc 1.1](https://kafka.apache.org/11/javadoc/org/apache/kafka/clients/producer/KafkaProducer.html), versión antigua).

No encontré ninguna API pública conocida que documente deduplicar "por usuario + IP + N segundos" sin ID.

**Fallos de la ventana userId(+IP)+1 s.** Algunos están documentados por analogía con SQS. El resto es **[Inferencia]** aplicada a esta app:

1. **Falso positivo con entradas legítimas idénticas.** Dos vasos de agua seguidos, o un agente que registra dos alimentos en paralelo, se descartan. Es el mismo efecto que SQS documenta para la deduplicación por contenido. Si la ventana mira el payload, el falso positivo se acota a payloads idénticos, que en agua son lo normal. Si no lo mira, descarta _cualquier_ segundo create.
2. **Falso negativo con el reintento lento.** El reintento manual tras un error llega al cabo de segundos y cae fuera de la ventana. Es el mismo límite que SQS documenta para reenvíos tras su intervalo de 5 minutos.
3. **Qué responder al duplicado.** Hay que guardar la respuesta original para devolverla (AWS pide una respuesta "semánticamente equivalente"). Si no, el cliente recibe un error o un vacío y no sabe si su entrada existe.
4. **La IP no ayuda.** En móvil cambia entre Wi-Fi y datos. Detrás de un proxy inverso es la del proxy, salvo que se confíe en `X-Forwarded-For`. Y varios dispositivos del mismo usuario comparten userId.
5. **Estado en memoria.** Un middleware con un mapa en memoria se pierde al reiniciar el proceso y no es atómico frente a la base de datos, salvo que se guarde en SQLite, y entonces ya es una tabla de claves.
6. **Ventana corrida por "último corregido".** Si el usuario corrige el valor tras un fallo, el payload difiere, la ventana lo deja pasar y quedan dos entradas: la vieja y la corregida.

## 5. Con qué frecuencia ocurren los duplicados

- **No hay cifras públicas.** No encontré datos primarios (de Stripe, AWS, Google ni navegadores) sobre la tasa de POST duplicados en aplicaciones reales. Cualquier afirmación de "no pasa nunca" o "pasa a menudo" carece de base pública. Esto vale para ambas posturas.
- **La regla HTTP.** RFC 9110 §9.2.2 dice que un cliente no debería reintentar automáticamente un método no idempotente salvo que sepa que es seguro, que algunos clientes adoptan un enfoque "más arriesgado" y adivinan, y que un proxy "MUST NOT" reintentar peticiones no idempotentes ([RFC 9110 §9.2.2](https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2)). MDN: "Successive identical `POST` requests may have additional effects, such as creating the same order several times" ([MDN: POST](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods/POST)).
- **Chromium es uno de esos clientes que adivinan.** Como se ve en §3, reenvía un POST ante un reset en una conexión reutilizada sin mirar el método, con un tope de 50 reintentos por errores de conexión (`kMaxRetryAttemptsOnConnectionErrors = 50`) ([Chromium source](https://chromium.googlesource.com/chromium/src/+/refs/heads/main/net/http/http_network_transaction.cc)). **[Inferencia]** `fetch()` en Chrome pasa por esta misma pila de red. No revisé Firefox ni Safari.
- **MCP y agentes.** El spec pide timeouts en todas las peticiones enviadas. Al vencer, el emisor debería mandar una cancelación y dejar de esperar ([MCP lifecycle](https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle)). La cancelación puede llegar cuando el servidor ya terminó, y el receptor puede ignorarla ([MCP cancellation](https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation)). Los errores de ejecución con `isError: true` están pensados para que el modelo "self-correct and retry" ([MCP tools](https://modelcontextprotocol.io/specification/2025-11-25/server/tools)). La anotación `idempotentHint` vale `false` por defecto ([MCP schema](https://modelcontextprotocol.io/specification/2025-11-25/schema)). **[Inferencia]** Un timeout del cliente MCP deja al agente sin saber si `log_food` se ejecutó, y lo natural para un LLM es volver a llamarlo. No encontré documentación de un cliente MCP concreto que diga si reintenta solo.
- **Estado actual del código.** En `apps/api/src/mcp/mcp.service.ts`, la instrucción de las herramientas pide al agente reutilizar el `requestId` al reintentar. `attempt` no se expone, así que vale 1, `attempt < 1` es falso y el reintento devuelve la entrada existente: para MCP ya rige "gana la primera escritura". Sin `requestId`, cada llamada crea una entrada (lo indica el SKILL.md de `formal-verify-log-once`).

## 6. Términos medios más baratos

- **Clave natural donde exista.** Ya se usa en el peso. Es lo más barato y no requiere nada del cliente ([AIP-133](https://google.aip.dev/133), [SQLite UPSERT](https://www.sqlite.org/lang_upsert.html)). Comidas y agua no tienen una.
- **Botón deshabilitado + clave.** Son complementarios: el botón quita el doble clic y la carga inútil; la clave cubre la respuesta perdida y los reintentos de red y de agentes. **[Inferencia]**
- **Clave sin `attempt` (gana la primera escritura).** Es la semántica de Stripe, IETF, AWS, Square y AIP-155: el reintento devuelve el resultado original, y la misma clave con otro payload es un error (`422` según el borrador IETF). Basta con `ON CONFLICT DO NOTHING` y leer la fila, más opcionalmente una huella del payload para devolver `422`. Coste para esta UI: si el usuario corrige valores tras un fallo, recibe la entrada vieja (o un 422) y tiene que editarla. **[Inferencia]**
- **Clave con `attempt` (gana la última pulsación).** No encontré un proveedor que lo documente. El borrador IETF lo desaconseja implícitamente, porque una clave no debe reutilizarse con otro payload. Lo que ganas: la corrección tras un fallo funciona sin pasos extra (la regla `LastPressWins`). Lo que pagas: una columna, más ramas en el modelo, y una semántica que un cliente externo (el agente) no espera. **[Inferencia]** Es una decisión de producto, no un requisito técnico.
- **Tabla genérica de claves o columnas por tabla.** Una tabla genérica (clave, usuario, huella, respuesta guardada, fecha) sigue el modelo de Stripe y de IETF. Sirve para cualquier endpoint y se puede purgar a las 24 h, pero el registro de la clave y la escritura deben ser atómicos (AWS lo exige), lo que en SQLite significa una transacción. Las columnas por tabla, como ahora, son atómicas gratis con un solo INSERT y no necesitan purga, pero hay que repetirlas en cada tabla y no guardan la respuesta: se reconstruye leyendo la fila, como hace `createdBy`. **[Inferencia]** Con dos tablas afectadas, las columnas por tabla son lo más simple.

## Comparación de opciones frente a los modos de fallo

✅ = lo evita · ❌ = no lo evita · ⚠️ = depende o lo evita a medias.

| Modo de fallo                                            | Ventana de tiempo (userId+IP, 1 s) | Solo botón deshabilitado | Clave natural                        | Clave, gana la primera                       | Clave, gana la última (`attempt`) |
| -------------------------------------------------------- | ---------------------------------- | ------------------------ | ------------------------------------ | -------------------------------------------- | --------------------------------- |
| Doble clic rápido                                        | ✅                                 | ✅                       | ✅                                   | ✅                                           | ✅                                |
| Respuesta perdida + reintento manual (segundos después)  | ❌ (fuera de ventana)              | ❌                       | ✅                                   | ✅                                           | ✅                                |
| Reintento automático del navegador (reset en keep-alive) | ⚠️ (si cae dentro de 1 s)          | ❌                       | ✅                                   | ✅                                           | ✅                                |
| Proxy o red móvil: 502/504 tras el commit                | ❌                                 | ❌                       | ✅                                   | ✅                                           | ✅                                |
| Agente o cliente MCP que reintenta tras un timeout       | ⚠️                                 | ❌ (no hay botón)        | ✅                                   | ✅ (si reutiliza la clave)                   | ✅ (si reutiliza la clave)        |
| Dos entradas idénticas legítimas seguidas                | ❌ (descarta la segunda)           | ✅                       | ❌ (no aplica: no hay clave natural) | ✅                                           | ✅                                |
| Corrección de valores tras un fallo                      | ❌ (crea dos)                      | ❌ (crea dos)            | ✅ (upsert)                          | ⚠️ (devuelve la vieja o 422; hay que editar) | ✅                                |
| Petición tardía que llega después de otra más nueva      | ❌                                 | ❌                       | ⚠️                                   | ✅                                           | ✅ (por `attempt`)                |
| Sobrevive a reinicios del proceso                        | ❌ (si está en memoria)            | n/a                      | ✅                                   | ✅                                           | ✅                                |
| Coste de implementación                                  | Bajo, pero con estado aparte       | Mínimo                   | Mínimo (si existe)                   | Bajo                                         | Medio                             |

## Fuentes

- Stripe, Idempotent requests: https://docs.stripe.com/api/idempotent_requests
- Stripe, Advanced error handling: https://docs.stripe.com/error-low-level
- IETF, draft-ietf-httpapi-idempotency-key-header-09: https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/
- AWS Builders' Library, Making retries safe with idempotent APIs: https://aws.amazon.com/builders-library/making-retries-safe-with-idempotent-APIs/
- PayPal, Idempotency: https://developer.paypal.com/api/rest/reference/idempotency/
- Square, Idempotency: https://developer.squareup.com/docs/build-basics/common-api-patterns/idempotency
- Adyen, API idempotency: https://docs.adyen.com/development-resources/api-idempotency
- GitHub, Best practices for using the REST API: https://docs.github.com/en/rest/using-the-rest-api/best-practices-for-using-the-rest-api
- Google, AIP-155 Request identification: https://google.aip.dev/155
- Google, AIP-133 Standard methods: Create: https://google.aip.dev/133
- SQLite, UPSERT: https://www.sqlite.org/lang_upsert.html
- PostgreSQL, INSERT … ON CONFLICT: https://www.postgresql.org/docs/current/sql-insert.html
- WHATWG HTML Standard, form submission: https://html.spec.whatwg.org/multipage/form-control-infrastructure.html
- React, useFormStatus: https://react.dev/reference/react-dom/hooks/useFormStatus
- React, useActionState: https://react.dev/reference/react/useActionState
- Wikipedia, Post/Redirect/Get (fuente secundaria): https://en.wikipedia.org/wiki/Post/Redirect/Get
- RFC 9110 §9.2.2: https://www.rfc-editor.org/rfc/rfc9110.html#section-9.2.2
- RFC 9113 §8.7: https://www.rfc-editor.org/rfc/rfc9113.html
- MDN, POST: https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Methods/POST
- Chromium, net/http/http_network_transaction.cc (main): https://chromium.googlesource.com/chromium/src/+/refs/heads/main/net/http/http_network_transaction.cc
- AWS SQS, SendMessage: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/APIReference/API_SendMessage.html
- AWS SQS, Exactly-once processing: https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-exactly-once-processing.html
- Apache Kafka, Design: https://kafka.apache.org/44/design/design/
- Apache Kafka 3.5, Producer configs: https://kafka.apache.org/35/generated/producer_config.html
- Apache Kafka 1.1, KafkaProducer Javadoc: https://kafka.apache.org/11/javadoc/org/apache/kafka/clients/producer/KafkaProducer.html
- MCP spec 2025-11-25, Lifecycle: https://modelcontextprotocol.io/specification/2025-11-25/basic/lifecycle
- MCP spec 2025-11-25, Cancellation: https://modelcontextprotocol.io/specification/2025-11-25/basic/utilities/cancellation
- MCP spec 2025-11-25, Tools: https://modelcontextprotocol.io/specification/2025-11-25/server/tools
- MCP spec 2025-11-25, Schema (ToolAnnotations): https://modelcontextprotocol.io/specification/2025-11-25/schema

Fuentes no alcanzadas o sin datos: las páginas generales de la documentación de Kafka (`/documentation`) solo devolvieron una redirección, así que usé la página de diseño versionada. Tampoco encontré datos públicos sobre la frecuencia real de los POST duplicados.
