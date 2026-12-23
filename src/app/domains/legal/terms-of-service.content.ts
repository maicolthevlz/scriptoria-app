import {uiText} from '../../shared/i18n/ui-locale';
/**
 * Términos y condiciones de Scriptoria.
 *
 * Misma disciplina que la política de privacidad: cada afirmación describe lo
 * que la aplicación hace de verdad, y `docs/legal/TERMS-OF-SERVICE.es.md` es
 * la copia legible del repositorio, comprobada por un test para que no puedan
 * divergir.
 *
 * La cláusula que más importa en un producto de escritura es la de propiedad
 * intelectual, y por eso va la primera y sin matices: quien escribe es dueño
 * de lo que escribe. Una licencia amplia «por si acaso» —el patrón habitual en
 * plantillas descargadas— sería, en una herramienta para novelistas, una razón
 * legítima para no usarla.
 */

import { LegalDocument } from './legal.models';

export const TERMS_OF_SERVICE: LegalDocument = {
  id: 'TERMS_OF_SERVICE',
  get title(){return uiText("Términos y Condiciones");},
  version: '1.1',
  effectiveDate: '2026-10-27',
  intro: [
    'Responsable: Michael Velasquez. País: Colombia. Privacidad y soporte: vorancorporation@gmail.com.',
    'Estas condiciones regulan el uso de Scriptoria. Al crear una cuenta las aceptas.',
    'Están escritas para que se entiendan. Si algo te parece ambiguo, la interpretación que vale es la que no te perjudica.',
  ],
  sections: [
    {
      get heading(){return uiText("Tu obra es tuya");},
      blocks: [
        {
          kind: 'callout',
          value: 'Conservas todos los derechos sobre lo que escribes y creas en Scriptoria. No adquirimos ninguna titularidad sobre tu obra, ni ahora ni si dejas de usar el servicio.',
        },
        {
          kind: 'text',
          value: 'El permiso técnico se limita a almacenar, mostrar y sincronizar contenido, generar las exportaciones solicitadas y procesar propuestas de IA que autorices. Participan proveedores de alojamiento y, si usas La Musa, proveedores de IA. No adquirimos permiso para publicar o vender tu obra. Los procesos de eliminación y las retenciones aplicables se describen en la política de privacidad.',
        },
        {
          kind: 'callout',
          value: 'La Musa usa IA generativa de terceros. No prometemos que todas sus modalidades tengan iguales condiciones sobre entrenar modelos o retener datos. Solo se enviará contexto para una propuesta autorizada a proveedores habilitados tras revisión. Sus respuestas pueden ser incorrectas: debes revisarlas antes de aplicarlas y puedes denunciarlas desde el asistente. No establecen canon ni modifican automáticamente tu obra.',
        },
        {
          kind: 'text',
          value: 'Escribir, consultar obras propias, guardar, recuperar, sincronizar y exportar no requieren anuncios, Tinta ni Premium. La exportación de cuenta JSON no incluye todos los archivos remotos: descarga adjuntos y comprueba tus respaldos antes de borrar datos.',
        },
      ],
    },
    {
      get heading(){return uiText("Tu cuenta");},
      blocks: [
        { kind: 'text', value: 'Necesitas una cuenta para usar Scriptoria. Eres responsable de mantener tu contraseña a salvo y de la actividad que ocurra bajo tu cuenta. Si crees que alguien ha accedido a ella, cámbiala y escríbenos.' },
        { kind: 'text', value: 'Scriptoria está dirigida a personas de 16 años o más. Si tienes 16 o 17 años, pueden ser necesarios el permiso y la intervención de tu representante legal según la legislación aplicable. Las herramientas de IA y la publicidad están sujetas además a requisitos específicos de sus proveedores.' },
        { kind: 'text', value: 'Puedes solicitar la eliminación desde Ajustes. La confirmación de la base activa no significa que hayan desaparecido instantáneamente archivos remotos, copias de infraestructura o registros con retención legal. La limpieza de archivos se procesa de forma diferida. Exporta antes de confirmar; eliminar la cuenta no cancela por sí solo una suscripción de la tienda.' },
      ],
    },
    {
      get heading(){return uiText("Planes y pagos");},
      blocks: [
        { kind: 'text', value: 'Scriptoria se puede usar gratis. El plan gratuito muestra anuncios y tiene algunos límites, como el número de imágenes por personaje.' },
        { kind: 'text', value: 'Supporter concede los beneficios y límites indicados en la oferta de compra vigente, incluida la experiencia sin anuncios mientras el derecho esté activo. No se interpreta como recursos ilimitados de proveedores externos ni acceso perpetuo a una suscripción.' },
        {
          kind: 'text',
          value: 'El cobro lo gestiona íntegramente Google Play. Nunca vemos ni tratamos tus datos de tarjeta. El precio, la moneda, la renovación automática y los impuestos son los que Google Play te muestre en el momento de la compra.',
        },
        {
          kind: 'callout',
          value: 'En la distribución Google Play puedes gestionar la renovación y solicitar un reembolso desde esa tienda. Contacta también con soporte si necesitas ayuda o quieres ejercer derechos de consumo. Las políticas de la tienda no sustituyen los derechos obligatorios que te reconozca la legislación aplicable.',
        },
        { kind: 'text', value: 'Al terminar tu suscripción pierdes las ventajas de Supporter, pero no pierdes nada de tu obra: tu contenido sigue siendo tuyo y accesible.' },
      ],
    },
    {
      get heading(){return uiText("Uso aceptable");},
      blocks: [
        { kind: 'text', value: 'Scriptoria es una herramienta de escritura y su contenido es privado por defecto. Aun así, hay cosas que no puedes hacer con ella:' },
        {
          kind: 'list',
          items: [
            'Subir material que infrinja derechos de autor de otra persona.',
            'Almacenar contenido cuya mera posesión sea ilegal, en particular material de abuso sexual infantil.',
            'Intentar acceder a cuentas, proyectos o datos que no sean tuyos.',
            'Interferir con el funcionamiento del servicio, sortear límites técnicos o automatizar el uso de forma que degrade el servicio para otros.',
            'Revender el acceso a Scriptoria o suplantar tu identidad ante los sistemas de pago.',
          ],
        },
        {
          kind: 'text',
          value: 'La ficción no es un incumplimiento. Escribir sobre crímenes, violencia o cualquier otro tema difícil es escribir: no moderamos el contenido de tu obra ni lo revisamos. Lo anterior se refiere a actos reales, no a lo que narres.',
        },
      ],
    },
    {
      get heading(){return uiText("Disponibilidad del servicio");},
      blocks: [
        { kind: 'text', value: 'Trabajamos para que Scriptoria esté disponible, pero no podemos garantizar que funcione sin interrupciones. Puede haber mantenimientos, fallos de nuestros proveedores o incidencias que escapan a nuestro control.' },
        {
          kind: 'callout',
          value: 'Conserva copias de tu obra. Scriptoria guarda versiones automáticas y te permite exportar en cualquier momento, y te recomendamos usarlo: ningún servicio —tampoco este— debería ser el único sitio donde exista tu novela.',
        },
        { kind: 'text', value: 'Podemos cambiar, añadir o retirar funciones. Si retiramos algo relevante para tu trabajo, te avisaremos con antelación dentro de la aplicación y te daremos forma de exportar lo afectado.' },
      ],
    },
    {
      get heading(){return uiText("Suspensión y cierre");},
      blocks: [
        { kind: 'text', value: 'Podemos suspender o cerrar una cuenta que incumpla el apartado de uso aceptable, o cuando la ley nos obligue. Salvo que sea legalmente imposible o exista riesgo para terceros, te lo comunicaremos y te daremos oportunidad de exportar tu obra.' },
        { kind: 'text', value: 'No cerramos cuentas por lo que escribas.' },
      ],
    },
    {
      get heading(){return uiText("Responsabilidad");},
      blocks: [
        { kind: 'text', value: 'Scriptoria se presta tal y como es. Dentro de lo que permita la ley aplicable, no respondemos de pérdidas indirectas ni del lucro cesante derivado del uso o de la imposibilidad de uso del servicio.' },
        { kind: 'text', value: 'Nada en estas condiciones limita los derechos que la legislación de consumo de tu país te reconozca, ni nuestra responsabilidad por dolo o negligencia grave. Si alguna cláusula resultara inválida, el resto sigue vigente.' },
      ],
    },
    {
      get heading(){return uiText("Cambios en estas condiciones");},
      blocks: [
        { kind: 'text', value: 'Si cambiamos algo relevante publicaremos una versión nueva con su fecha y te lo comunicaremos dentro de la aplicación antes de que surta efecto. Guardamos constancia de qué versión aceptaste y cuándo. Si no aceptas la nueva, puedes exportar tu obra y cerrar tu cuenta.' },
      ],
    },
  ],
};
