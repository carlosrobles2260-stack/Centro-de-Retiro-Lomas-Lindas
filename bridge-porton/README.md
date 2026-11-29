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

## 1) Lo que necesitas (lista de compras)

| Cosa | Para qué | Nota |
|---|---|---|
| Sonoff Basic R2 / RF | el relé que ya tienes | ✔ ya comprado |
| **Relé de acople / interfaz** (bobina 120 VAC, contacto seco NA/COM) | **aislar** el brazo de los 110 V | ~RD$300–600. **Importante**, ver seguridad abajo |
| Mini computador siempre encendido en la caseta | correr el puente | Raspberry Pi, mini‑PC, o un **teléfono Android viejo** con Termux |
| (si flasheas) adaptador USB‑TTL 3.3 V | poner Tasmota al Sonoff | solo una vez; o pídelo ya flasheado |

> La caseta ya tiene Wi‑Fi (el mismo que usa el sistema). El Sonoff y el puente
> deben estar en esa red.

---

## 2) Montaje físico del Sonoff ⚠️ (que lo haga un técnico)

El Sonoff Basic **conmuta corriente (110 V)**: su relé entrega *vivo de salida*,
**no** un contacto libre. La barrera, en cambio, se abre cerrando por un instante
dos terminales de **bajo voltaje** ("ABRIR" / "OPEN" / botón). Conectar los 110 V
del Sonoff directo a esa entrada **daña el control de la barrera**.

**Solución segura (recomendada):** el Sonoff alimenta la **bobina de un relé de
acople**; el **contacto seco** de ese relé (NA–COM) se conecta a la entrada
"ABRIR" del control de la barrera. Así el brazo queda aislado de los 110 V.

```
110V  ─L─►  Sonoff (N y L para alimentarse)  ─L salida─►  bobina del relé de acople
                                                          relé de acople: contacto NA/COM (seco)
                                                                 └──►  terminales "ABRIR" del control de la barrera
```

- **Pulso momentáneo, no fijo:** la barrera necesita un toque de ~1 segundo, no
  quedarse "encendida". Lo resolvemos con `PulseTime` en el Sonoff (paso 3).
- La marca/modelo del control de la barrera define los terminales exactos. 
  **Dime el modelo** y te paso el diagrama puntual.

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

## 4) Instalar y correr el puente

Necesitas **Node.js 18 o superior** en el equipo de la caseta.

```bash
# 1) copiar esta carpeta "bridge-porton" al equipo de la caseta
cd bridge-porton

# 2) instalar dependencias
npm install

# 3) crear el archivo de configuración
cp .env.example .env
#    edítalo: pega el TOKEN del panel y pon la IP del Sonoff

# 4) correr
npm start
```

El **token** sale del panel: **Control de acceso → Puente de la caseta → Token
del puente** (botón *Copiar*). Pégalo en `BRAZO_TOKEN` dentro de `.env`.

Cuando arranca, verás en el panel el estado **● Conectado**. Haz clic en
**Probar barrera**: el brazo debe abrir en 1–2 segundos.

### Que arranque solo (recomendado)

- **Raspberry Pi / mini‑PC (Linux):** usar `pm2`:
  ```bash
  sudo npm install -g pm2
  pm2 start abridor.js --name porton
  pm2 save && pm2 startup     # sigue las instrucciones que imprime
  ```
- **Teléfono Android viejo:** instalar **Termux** + **Termux:Boot**, poner el
  arranque de `node abridor.js` en el boot. (Déjalo cargando y conectado al Wi‑Fi.)

---

## 5) Conectar en el panel (una sola vez)

1. Entra como **administración** → **Control de acceso**.
2. En *¿Cómo se abre la barrera?* elige **Local con puente en la caseta**.
3. Copia el **token** al `.env` del puente.
4. Arranca el puente → debe aparecer **● Conectado**.
5. **Probar barrera** → el brazo abre. ¡Listo!

Desde ese momento, cada escaneo de QR válido en el portón abre el brazo y queda
registrado en la **bitácora de accesos** (quién, cuándo, entrada/salida).

---

## Preguntas frecuentes

- **¿Y si se cae el internet?** El puente no podrá recibir órdenes del servidor.
  Para esos casos, deja el **control remoto RF 433 MHz** del Sonoff RF como
  respaldo manual del guardia (funciona sin Wi‑Fi ni internet).
- **¿El propietario abre desde su teléfono a distancia?** **No.** Por seguridad,
  solo se abre mostrando el **QR en el portón**. (Decisión de la administración.)
- **¿Una captura de pantalla del QR sirve para colarse?** No: el QR **rota** cada
  pocos segundos y cada pase se usa una sola vez (antipassback).
