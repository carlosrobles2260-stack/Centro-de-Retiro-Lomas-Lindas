# Preferencias del proyecto

## ⚠️ REGLA N.º 1 — TODO EN ESPAÑOL (el usuario la ha corregido varias veces)

**Cada palabra que el usuario lea debe estar en español. Sin excepciones.**

Esto incluye, además de las respuestas y resúmenes:
- Los **avisos de avance** entre una herramienta y otra ("Reviso…",
  "Ahora compilo y publico…", "La copia local estaba apagada…").
- Los comentarios intermedios, explicaciones de errores y preguntas.
- Las descripciones de los comandos que ejecuto.
- El código, nombres de variables, comentarios y mensajes de commit.

**Errores que ya cometí y no debo repetir:** en conversaciones largas, después
de reinicios de la sesión o tras muchas herramientas seguidas, empecé a
escribir los avisos de avance en inglés ("The local copy was stopped…",
"Building and publishing.", "Now I'm checking…"). El usuario sigue el
desarrollo leyendo esos avisos: si salen en inglés, pierde el hilo.

**Antes de enviar cualquier texto, comprobar: ¿está en español?** Si una
frase empezó en inglés, reescribirla en español antes de enviarla.

## Idioma
- **El idioma de este usuario es el español.** Responder y comunicarse siempre
  en español (incluyendo mensajes, explicaciones y resúmenes).
  Esto incluye **todo**: los avisos de avance mientras trabajo ("estoy
  revisando…", "publico…"), los comentarios intermedios y el resumen final.
  Nunca cambiar a inglés, aunque la conversación sea larga. El código,
  nombres de variables y mensajes de commit también se mantienen en español,
  como en el resto del proyecto.

## Contexto
- Proyecto: ERP del Centro de Retiro Lomas Lindas (gestión administrativa y de
  control de seguridad).
- Stack: Node.js + Express (SQLite/PostgreSQL) en el backend, React + Vite (PWA)
  en el frontend.
- Despliegue: VPS Contabo (13.140.236.51). Web en https://lomaslindas.duckdns.org
  (HTTPS con Caddy). Auto-despliegue cada 10s (systemd `lomas-autodeploy`) al
  hacer push a la rama; corre los seeds idempotentes.
- Correo: Brevo (SMTP), remitente único verificado = carlosrobles2260@gmail.com.

## Reglas de Oro (seguir siempre)
1. **Iniciativa primero.** Antes de pedirle al usuario que haga algo, investigar
   y resolverlo yo mismo si es posible (p. ej. capturar/leer datos del sistema,
   probar, deducir). Solo pedirle acción cuando de verdad es indispensable
   (credenciales que no tengo, decisiones de negocio, algo fuera de mi alcance).
   Siempre investigar y **recomendar** antes de delegar en el usuario.
2. **Propagar las mejoras.** Cuando corregimos o mejoramos un proceso en un
   módulo, revisar si ese mismo cambio aplica a **otros módulos** de la app y
   proponerlo/aplicarlo, para avanzar más rápido y mantener consistencia.
3. **Cada límite dice la solución.** Carlos no quiere que lo llamen por cada
   restricción. Todo aviso de error o límite (servidor y pantalla) debe decir
   en lenguaje sencillo **qué hacer** para resolverlo solo. Ej.: no «Máximo
   60», sino «Máximo 60 por invitación. ¿Son más? Deja 60 aquí y crea otra
   invitación para el resto». Nunca recortar un número en silencio.
4. **Mensajes para enviar, siempre listos para copiar y pegar.** Todo mensaje
   que Carlos tenga que mandar a alguien (WhatsApp, correo, grupo, privado) va
   **dentro de un bloque de código** (``` … ```), que en la app trae el botón
   de copiar. Nunca en cita («>») ni mezclado con mi explicación. Un bloque por
   mensaje (si son para varias personas, un bloque para cada una, con el
   destinatario indicado arriba del bloque). Dentro del bloque, solo el texto
   a enviar, sin notas mías.
