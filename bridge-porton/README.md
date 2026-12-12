# Puente del portón — Lomas Lindas

Abre el **brazo/barrera del portón** cuando el sistema valida un acceso por QR.
Este "puente" es un programita que corre en la **caseta** (en la misma red Wi‑Fi
que el relé Sonoff) y le pregunta al servidor *"¿hay que abrir?"*. Cuando hay una
orden válida, le da el pulso al relé por la red local.

```
Guardia escanea el QR  →  servidor valida (al día, activo, no reingreso)
                       →  encola "abrir"  →  el PUENTE lo toma  →  pulso al Sonoff  →  sube el brazo
```

Así el servidor (en la nube) **nunca** necesita alcanzar el relé directamente: no
hay que abrir puertos en el router ni depender de la nube de terceros. Todo el
tramo final ocurre dentro de tu propiedad.

---

## Son 3 brazos

El proyecto tiene **tres brazos**, y cada uno lleva **su propio relé Sonoff**:

| Brazo | Barrera | Nombre en el sistema |
|---|---|---|
| Entrada | ZKTeco (pluma larga, logo "P") | `entrada` |
| Salida | ZKTeco (pluma larga, logo "P") | `salida` |
| Entrada de propietarios | ZKTeco **CMP200** | `propietarios` |

> Las tres son ZKTeco y usan la **misma tarjeta de control**, así que se cablean igual.

**Un solo puente** (un teléfono/mini‑PC en la caseta) maneja los tres: sabe la IP
de cada Sonoff y le da el pulso al que corresponda. Puedes empezar con **uno**
(p. ej. solo Entrada) y agregar los otros después.

## 1) Lo que necesitas (lista de compras)

| Cosa | Cantidad | Para qué |
|---|---|---|
| Sonoff Basic R2 / RF | **3** (uno por brazo) | el relé que da el pulso |
| **Relé de acople / interfaz** (bobina 120 VAC, contacto seco NA/COM) | **3** | **aislar** cada brazo de los 110 V (ver seguridad) |
| Teléfono Android (puede ser viejo) con Termux | 1 | correr el puente, siempre encendido y en el Wi‑Fi |
| (si flasheas tú) adaptador USB‑TTL 3.3 V | 1 | poner Tasmota a los Sonoff; o pídelos ya flasheados |

> La caseta ya tiene Wi‑Fi (el mismo que usa el sistema). Los 3 Sonoff y el
> teléfono del puente deben estar en esa red.

---

## 2) Montaje físico con barrera ZKTeco ⚠️ (que lo haga un técnico)

Las tres barreras son ZKTeco y usan la misma tarjeta de control. En el diagrama
impreso dentro de la puerta del gabinete, busca el bloque **"Line‑controlled
interface"** (botonera cableada), con cuatro terminales:

```
G   STOP   DOWN   UP
```
- **UP** = subir la pluma (ABRIR)  ← este usamos
- **DOWN** = bajar · **STOP** = parar · **G** = común (tierra de señal)

**Para abrir se cierra por ~1 s el terminal UP con G.** Es un disparo de **bajo
voltaje** (contacto seco), no admite 110 V.

El Sonoff Basic **conmuta 110 V**: su relé entrega *vivo de salida*, no un contacto
libre. Conectar 110 V a UP/G **dañaría** la tarjeta. Por eso va un **relé de acople**
en medio, que aísla todo:

```
110V ─L,N─►  Sonoff (se alimenta con N y L)  ─L de salida─►  bobina del RELÉ DE ACOPLE (120 VAC)
                                                             contacto seco del acople (NO–COM)
                                                                   └──►  terminales  UP  y  G  de la tarjeta
```

- **Atajo (recomendado):** los brazos ya abren con un **botón manual de subir/bajar**.
  Conecta el contacto del relé **en paralelo con el botón de SUBIR** (esos dos cables
  son justamente `UP` y `G`). No hay que buscar terminales ni modificar la tarjeta, y
  el **botón manual sigue funcionando** igual.
- **Pulso momentáneo, no fijo:** la pluma sube con un toque de ~1 s y **baja sola**
  por su temporizador. El pulso lo damos con `PulseTime` en el Sonoff (paso 3).
- La fotocelda / "crash proof" (terminal **PHO**) evita que baje sobre un vehículo:
  no se toca, sigue igual.
- **Prueba antes de conectar el Sonoff:** con la barrera encendida, puentea **UP**
  con **G** con un cablecito por 1 s → la pluma debe subir. Así confirmas los
  terminales. (La propia tarjeta avisa: *"Cut off power before installation"* —
  corta la corriente para cablear.)
- **Alternativa aún más limpia:** estas ZKTeco traen **receptor RF** para sus
  controles remotos. Se puede hacer que el Sonoff RF "aprenda" como un control y
  dispare la apertura **sin tocar la tarjeta**. Si la cabina trae ese receptor, es
  la opción menos invasiva.
- Nunca metas los 110 V directo a UP/G. Siempre vía el relé de acople (contacto seco).

---

## 3) Flashear Tasmota y configurar el pulso

1. Instala **Tasmota** en el Sonoff (con el adaptador USB‑TTL, o pídelo
   pre‑flasheado). Guía oficial: https://tasmota.github.io/docs/
2. Conéctalo a tu Wi‑Fi 2.4 GHz. Anota su **IP** (p. ej. `192.168.1.50`) y
   **resérvala en el router** (DHCP estático) para que no cambie.
3. En la consola de Tasmota (Consola → *Console*), fija el pulso momentáneo:
   ```
   PulseTime1 12        (12 = 1.2 segundos; cada unidad son 0.1 s)
   ```
   Con esto, un `Power1 ON` se **apaga solo** tras 1.2 s. Perfecto para el brazo.
4. (Opcional) ponle usuario/clave web a Tasmota y anótalos para el `.env`.

Prueba: abre `http://LA-IP-DEL-SONOFF/` y pulsa el botón; debes oír el clic del
relé y el relé de acople, y el brazo debe subir.

---

## 4) Instalar y correr el puente en un Android (Termux)

> El puente **no necesita instalar nada** (`npm install` no hace falta): es un solo
> archivo que corre con Node. Solo copias `abridor.js` y tu `.env`.

1. Instala **Termux** y **Termux:Boot** desde **F‑Droid** (la versión de Play Store
   está desactualizada): https://f-droid.org/packages/com.termux/ y
   https://f-droid.org/packages/com.termux.boot/
2. Abre Termux y pon:
   ```bash
   pkg update && pkg install nodejs
   mkdir -p ~/porton && cd ~/porton
   ```
3. Copia a `~/porton` los archivos **abridor.js** y **.env**. (Puedes crear el `.env`
   con `nano .env`, pegar el contenido de `.env.example` y completarlo.)
   - `BRAZO_TOKEN`: cópialo del panel **Control de acceso → Puente de la caseta**.
   - `TASMOTA_ENTRADA`, `TASMOTA_SALIDA`, `TASMOTA_PROPIETARIOS`: la IP de cada Sonoff.
     (Si de momento tienes uno solo, usa `TASMOTA_URL` y sirve para todos.)
4. Arranca:
   ```bash
   node abridor.js
   ```
   Verás en consola los 3 brazos con su IP. En el panel aparecerá **● Conectado**.
   Pulsa **Probar → Entrada / Salida / Propietarios**: el brazo abre en 1–2 s.

### Que arranque solo al prender el teléfono

Con **Termux:Boot** instalado:
```bash
mkdir -p ~/.termux/boot
printf '#!/data/data/com.termux/files/usr/bin/sh\ntermux-wake-lock\ncd ~/porton && node abridor.js\n' > ~/.termux/boot/porton.sh
chmod +x ~/.termux/boot/porton.sh
```
Deja el teléfono **cargando**, con el **Wi‑Fi fijo** y la batería sin optimizar para
Termux (Ajustes de Android → Batería → sin restricción), para que no lo apague.

> **Raspberry Pi / mini‑PC (Linux):** también sirve. `pkg`/`apt install nodejs`,
> copia los archivos y usa `pm2 start abridor.js --name porton` + `pm2 save` +
> `pm2 startup` para que arranque solo.

---

## 5) Conectar en el panel (una sola vez)

1. Entra como **administración** → **Control de acceso**.
2. En *¿Cómo se abre la barrera?* elige **Local con puente en la caseta**.
3. Copia el **token** al `.env` del puente.
4. Arranca el puente → debe aparecer **● Conectado**.
5. **Probar** cada brazo (Entrada / Salida / Propietarios) → el brazo abre. ¡Listo!

Desde ese momento, cada escaneo de QR válido en el portón abre el brazo del carril
correspondiente y queda registrado en la **bitácora de accesos** (quién, cuándo,
entrada/salida).

---

## 6) Quién escanea el QR en cada carril

El brazo lo abre el sistema cuando **alguien escanea el QR** del pase. La pantalla
es **Portón** (menú *Seguridad y accesos → Portón (escanear QR)*), que se abre con
un usuario de rol **seguridad**:

- **Entrada y Salida:** las opera el **guardia** desde su teléfono. Elige el carril
  arriba y apunta la cámara al QR del propietario/visitante.
- **Propietarios (autoservicio):** una **tablet o teléfono fijo**, montado en el
  carril con la cámara hacia el conductor, cargando y en el Wi‑Fi. Déjalo abierto
  en la pantalla **Portón** con el carril **Propietarios** seleccionado (sesión de
  un usuario de seguridad). Ese carril **solo** abre para residentes; un pase de
  visitante ahí es rechazado. El QR rota y es de un solo uso, así que no se puede
  reutilizar una captura.

> Sugerencia: para el kiosco, un soporte con el teléfono/tablet protegido de la
> lluvia y el sol, y la pantalla siempre encendida (ajustes de Android → pantalla
> → tiempo de espera largo, o una app de kiosco).

---

## Preguntas frecuentes

- **¿Y si se cae el internet?** El puente no podrá recibir órdenes del servidor.
  Para esos casos, deja el **control remoto RF 433 MHz** del Sonoff RF como
  respaldo manual del guardia (funciona sin Wi‑Fi ni internet).
- **¿El propietario abre desde su teléfono a distancia?** **No.** Por seguridad,
  solo se abre mostrando el **QR en el portón**. (Decisión de la administración.)
- **¿Una captura de pantalla del QR sirve para colarse?** No: el QR **rota** cada
  pocos segundos y cada pase se usa una sola vez (antipassback).
- **¿Un solo teléfono para los 3 brazos?** Sí, basta uno en la caseta mientras
  esté en el mismo Wi‑Fi que los 3 Sonoff.

---

## Fuentes (manual de la barrera CMP200)

- Manual de usuario ZKTeco CMP‑200 (ManualsLib): https://www.manualslib.com/manual/2011380/Zkteco-Cmp-200.html
- Manual de usuario CMP200 (ZKTeco, PDF): https://d3qn5y78cbf9bg.cloudfront.net/media/post_file/Manual-Usuario-CMP200_03922993-e7ad-453d-81f1-4a657b9fd477.pdf
- Barrier Gate ProBG Series — User Manual (ZKTeco, PDF): https://www.zkteco-bd.com/uploads/page/barrier-gate-user-manual_20190103.pdf
