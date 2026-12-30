---
page: browser
lang: es
title: Ciclismo indoor en el navegador, sin instalar
description: Ciclismo indoor en el navegador con Chrome o Edge, sin descargas. Conecta tu rodillo inteligente por Bluetooth o usa la aplicación gratuita para Android.
faq:
  - q: ¿Se puede hacer ciclismo indoor en un navegador web?
    a: Sí. Abre OpenRadlr en Chrome o Edge en Windows, macOS, Android o ChromeOS, conecta tu rodillo inteligente por Bluetooth y pedalea. No hay nada que descargar ni instalar.
  - q: ¿Por qué no funciona en Safari ni en Firefox?
    a: Para conectar con un rodillo hace falta Web Bluetooth, una función del navegador que ofrecen Chrome y Edge, pero no Safari ni Firefox. Sin ella, la página no puede llegar a tu rodillo.
  - q: ¿Funciona en un iPhone o un iPad?
    a: No en Safari. El navegador gratuito Bluefy añade Web Bluetooth en iOS, así que abre OpenRadlr allí. No existe una aplicación de OpenRadlr para iOS.
  - q: ¿Necesito un rodillo para probarlo?
    a: No. Sin rodillo puedes explorar las islas de la bahía a pie, en bici o en barco, o pedalear en la isla principal con las pulsadores del móvil.
---

# Ciclismo indoor en el navegador

**Con OpenRadlr puedes hacer ciclismo indoor en el navegador: abre la página en Chrome o Edge, conecta tu rodillo inteligente por Bluetooth y pedalea.** No hay descarga, ni instalador, ni cuenta. Funciona en Windows, macOS, Android y ChromeOS, y la página es el juego completo: una isla en 3D con otros ciclistas, bots, carreras, clases en grupo y entrenamientos ERG. En un iPhone o iPad necesitas el navegador Bluefy, y en Android puedes usar en su lugar una aplicación gratuita.

## ¿Por qué solo Chrome y Edge?

Una página web solo puede hablar con tu rodillo si el navegador ofrece **Web Bluetooth**, el estándar que permite a una página conectarse a un dispositivo Bluetooth después de que lo elijas de una lista. Chrome y Edge lo incluyen. Safari y Firefox no, así que OpenRadlr no puede llegar a un rodillo desde ellos. Es un límite de los navegadores, no del juego.

Qué funciona dónde:

| Usas | Navegador | Funciona |
| --- | --- | --- |
| Windows, macOS, ChromeOS | Chrome o Edge | Sí |
| Android | Chrome o Edge | Sí, o usa la aplicación |
| Android | Aplicación de Google Play | Sí, con Bluetooth nativo |
| iPhone, iPad | Navegador Bluefy | Sí |
| iPhone, iPad | Safari, Chrome | Sin Bluetooth |
| Cualquiera | Firefox, Safari en Mac | Sin Bluetooth |

## Cómo empezar en dos minutos

1. Abre la aplicación en Chrome o Edge.
2. Escribe un nombre. Ese es todo el registro.
3. Pulsa el botón de conexión de tu rodillo y elígelo en la lista del navegador. Si no aparece nada, despierta el rodillo pedaleando y cierra cualquier otra aplicación que esté conectada a él.
4. Elige una ruta y pedalea.

Sin cuenta, tu perfil con peso, FTP y dispositivos se queda en el almacenamiento de tu navegador en ese dispositivo. Varios ciclistas pueden compartir un mismo dispositivo. Una cuenta opcional guarda una copia de tu perfil, tu progreso y tus salidas y los sincroniza con tus otros dispositivos, la frecuencia cardiaca solo si lo permites.

## Qué añade la aplicación para Android

La aplicación gratuita para Android en Google Play ejecuta el mismo juego con **Bluetooth nativo**. Eso significa que no hay selector del navegador y que las funciones son las mismas. Elige la aplicación si pedaleas con un móvil o una tableta, y el navegador en un ordenador. Ambos se conectan al mismo servidor, así que los ciclistas de uno y otro aparecen en las mismas carreteras. No hay aplicación para iOS; el navegador Bluefy es la vía en un iPhone o iPad.

## ¿Navegador o juego de escritorio?

Un juego en el navegador tiene ventajas reales para el ciclismo indoor:

- **Sin instalar ni actualizar.** La página es siempre la última versión. No hay una descarga de 1 GB antes de tu primera salida.
- **Cualquier ordenador.** Sirve un portátil del trabajo, un Chromebook o una tableta de repuesto, sin instalar nada.
- **Tu propio servidor es fácil.** Código abierto y un contenedor Docker: un club puede alojar su propio servidor y pedalear junto.
- **El móvil como segunda pantalla.** Empareja tu móvil como cabina junto al rodillo y ordena mosaicos para la potencia, la frecuencia cardiaca y las zonas.

Los inconvenientes también son reales. Un juego en el navegador no iguala los gráficos de un motor nativo en un PC para juegos, y depende de Web Bluetooth, que solo admiten algunos navegadores. En un dispositivo poco potente, OpenRadlr funciona en 2D o con un vídeo grabado en lugar de construir el mundo 3D completo.

## Pruébalo sin rodillo

Elige **Explorar las islas** en la pantalla de inicio para caminar, nadar o moverte en bici, kayak o catamarán por las islas de la bahía. Te cruzas con los ciclistas en sus rutas, y ellos te ven. O elige **Pulsadores del móvil** y toca izquierda y derecha por turnos para pedalear en la isla principal con sus ciclistas y bots; esas salidas se quedan en OpenRadlr, sin subida a Strava. Un medidor de potencia en un rodillo clásico también funciona, sin control de la resistencia. ¿Dudas de que tu rodillo sirva? Mira la [lista de rodillos compatibles](/es/rodillos/). ¿Comparas con Zwift y otros? La página de la [alternativa gratuita a Zwift](/es/alternativa-gratuita-a-zwift/) tiene la tabla.

## Tus salidas son tuyas

Cada salida conserva su curva de potencia, su frecuencia cardiaca y su desnivel. Envíala a Strava como salida virtual con mapa, o descarga archivos .fit, .gpx y .tcx. Código abierto significa que puedes leer lo que hace la página y alojarla tú.

## Fuentes

*Verificado en diciembre de 2026.*

- Web Bluetooth · [MDN](https://developer.mozilla.org/en-US/docs/Web/API/Web_Bluetooth_API) · [Compatibilidad de navegadores](https://caniuse.com/web-bluetooth)
- OpenRadlr · [Dispositivos compatibles](https://github.com/Lethonium/OpenRadlr/blob/main/docs/devices.md)
