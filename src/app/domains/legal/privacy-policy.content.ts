import {uiText} from '../../shared/i18n/ui-locale';
/**
 * Texto de la política de privacidad que ve el usuario dentro de la app.
 *
 * Es la fuente única: `docs/legal/PRIVACY-POLICY.es.md` es la copia legible
 * del repositorio y un test comprueba que ambas declaran la misma versión, de
 * modo que no puedan divergir en silencio.
 *
 * Vive como dato estructurado y no como markdown porque el documento se
 * renderiza dentro de la aplicación —también sin conexión— y meter un
 * intérprete de markdown en el bundle para mostrar dos páginas de texto sería
 * pagar peso y superficie de ataque por nada.
 *
 * Cada afirmación de aquí se corresponde con algo comprobable en el código.
 * Si el código cambia y esto no, la política miente: ese es el motivo de que
 * `docs/compliance/DATA-INVENTORY.md` se mantenga al día primero.
 */

import { LegalDocument } from './legal.models';

export const PRIVACY_POLICY: LegalDocument = {
  id: 'PRIVACY_POLICY',
  get title(){return uiText("Política de Privacidad");},
  version: '1.1',
  effectiveDate: '2026-10-27',
  intro: [
    'Responsable: Michael Velasquez. País: Colombia. Privacidad y soporte: vorancorporation@gmail.com.',
    'Esta política describe qué datos trata Scriptoria, por qué, quién más los ve y qué puedes hacer al respecto.',
    'Está escrita desde el inventario técnico real de la aplicación, no desde una plantilla. Si algo de lo que lees aquí no coincide con lo que hace la aplicación, es un error nuestro y queremos saberlo.',
  ],
  sections: [
    {
      get heading(){return uiText("Lo esencial, primero");},
      blocks: [
        {
          kind: 'callout',
          value: 'Tu obra es privada por defecto. La sincronización envía contenido a los servidores de Scriptoria y sus proveedores de alojamiento. Story Compiler analiza localmente; La Musa es opcional y envía tu indicación, fragmentos y contexto recuperado del proyecto a proveedores de IA cuando autorizas una propuesta. No es necesario usar IA para escribir, guardar o exportar.',
        },
        {
          kind: 'text',
          value: 'Recogemos métricas técnicas muestreadas de rendimiento: tipo de operación, área de la aplicación, plataforma, duración y contadores. No incluyen texto del manuscrito, títulos, direcciones ni parámetros de navegación. Los SDK de publicidad, notificaciones y compras también pueden tratar actividad y diagnósticos según sus políticas.',
        },
        {
          kind: 'text',
          value: 'Nunca vemos tus datos de pago. El cobro ocurre íntegramente dentro de Google Play; nosotros recibimos un identificador opaco de la compra y su estado.',
        },
      ],
    },
    {
      get heading(){return uiText("Qué datos tratamos");},
      blocks: [
        { kind: 'text', value: 'Cuenta e identidad: correo, credenciales gestionadas por Supabase Auth, nombre visible, avatar, preferencias y constancia de las versiones legales aceptadas. No guardamos la contraseña en texto claro en el perfil.' },
        { kind: 'text', value: 'Tu obra: documentos, capítulos y escenas; versiones anteriores guardadas automáticamente; fichas de personajes, lugares y objetos; relaciones, cronologías y tramas; ideas y notas; Project DNA; e imágenes que subas. Las imágenes se guardan en un espacio privado y no son accesibles públicamente por URL.' },
        { kind: 'text', value: 'Suscripción: el identificador de compra que entrega Google Play, el estado de tu suscripción y los permisos que concede. Usamos un identificador de cuenta ofuscado para ligar la compra a tu perfil sin revelar a Google quién eres dentro de Scriptoria.' },
        { kind: 'text', value: 'Avisos: identificadores de dispositivo y cuenta, zona horaria y preferencias para entregar notificaciones y respetar los horarios. OneSignal también puede obtener zona horaria y señales técnicas desde su SDK.' },
        { kind: 'text', value: 'El SDK de notificaciones recoge además, por su cuenta, señales técnicas de tu dispositivo: sistema operativo, modelo, idioma, zona horaria, país, operador de red, versión de la aplicación y datos de sesión. No recoge tu identificador publicitario, y no le pedimos ni usamos tu ubicación GPS.' },
        { kind: 'text', value: 'Correo: tu dirección y un registro de qué plantilla se envió y con qué resultado. Ese registro no guarda ni el asunto ni el cuerpo del mensaje.' },
        { kind: 'text', value: 'Publicidad: AdMob puede tratar identificadores publicitarios, dirección IP, ubicación aproximada inferida, interacciones y diagnósticos. UMP comprueba si se pueden solicitar anuncios y permite gestionar preferencias cuando corresponde. Supporter con derecho activo no recibe anuncios. La publicidad no condiciona el acceso a tu obra.' },
        { kind: 'text', value: 'Persistencia local: borradores, cola de cambios y preferencias se guardan en el dispositivo; los cambios pendientes se envían al sincronizar. Desinstalar o borrar datos puede eliminar cambios aún no sincronizados. Conserva exportaciones y respaldos propios.' },
        { kind: 'text', value: 'Dictado opcional: al pulsar el micrófono se solicita permiso de audio. El servicio de reconocimiento del dispositivo puede procesar voz en servidores de su proveedor; no garantizamos reconocimiento exclusivamente local. Puedes escribir sin activar el micrófono.' },
        { kind: 'text', value: 'La Musa: los destinatarios posibles son Gemini, Groq y Cloudflare AI, según tu selección y los proveedores habilitados. El contexto puede incluir capítulos, escenas, entidades, relaciones y canon. Sus condiciones y retenciones difieren; el servicio gratuito de Gemini puede utilizar entradas y salidas para mejorar productos. No envíes información sensible. Una denuncia de respuesta envía su identificador, motivo y comentario voluntario, sin adjuntar automáticamente tu obra.' },
      ],
    },
    {
      get heading(){return uiText("Con quién compartimos datos");},
      blocks: [
        {
          kind: 'table',
          headers: ['Proveedor', 'Para qué', '¿Recibe tu obra?'],
          rows: [
            ['Supabase', 'Alojar tu cuenta, tu obra y tus archivos', 'Sí — es donde vive tu cuenta'],
            ['Cloudflare R2', 'Almacenar imágenes y archivos adjuntos', 'Los archivos que subas, que pueden contener texto'],
            ['Gemini, Groq y Cloudflare AI', 'Generar propuestas opcionales de La Musa', 'Sí: el contexto necesario para la propuesta autorizada'],
            ['Google Play', 'Cobrar y validar la suscripción', 'No'],
            ['Adapty', 'Gestionar el ciclo de vida de la suscripción', 'No'],
            ['Resend', 'Entregar el correo transaccional', 'No'],
            ['OneSignal', 'Entregar las notificaciones', 'No'],
            ['Google AdMob', 'Mostrar anuncios en el plan gratuito', 'No'],
          ],
        },
        {
          kind: 'callout',
          value: 'No se debe interpretar el uso de Scriptoria como una garantía de que todos los proveedores de IA tienen las mismas condiciones sobre entrenamiento o retención. Puedes rechazar el envío a IA y continuar usando tu obra. La publicidad tiene su propio tratamiento de datos y controles de consentimiento.',
        },
        { kind: 'text', value: 'Los proveedores pueden procesar información fuera de tu país, incluidos Estados Unidos y otras regiones de sus infraestructuras. Las regiones, contratos y garantías aplicables deben consultarse en la política pública vigente; no afirmamos que todos los datos permanezcan en Colombia o en la Unión Europea.' },
      ],
    },
    {
      get heading(){return uiText("Cuánto conservamos cada cosa");},
      blocks: [
        {
          kind: 'table',
          headers: ['Dato', 'Conservación'],
          rows: [
            ['Cuenta y perfil', 'Mientras la cuenta exista'],
            ['Tu obra y sus versiones', 'Mientras el proyecto exista en tu cuenta'],
            ['Registros técnicos y de proveedores', 'Tienen ciclos de conservación propios; borrar la cuenta no demuestra su eliminación instantánea'],
            ['Archivos remotos eliminados', 'Se ponen en una cola de limpieza; su eliminación física puede ser posterior a la confirmación de cuenta'],
            ['Datos de suscripción', 'Mientras la cuenta exista, salvo obligación legal'],
            ['Borradores sin conexión', 'Hasta sincronizar o borrar los datos de la app'],
          ],
        },
        { kind: 'text', value: 'Enviar un proyecto a la papelera no equivale a borrarlo permanentemente. La eliminación de cuenta retira identidad y datos asociados de la base activa; la limpieza de archivos es diferida. Copias de infraestructura, registros sujetos a obligaciones legales y proveedores requieren sus propios plazos y procedimientos.' },
      ],
    },
    {
      get heading(){return uiText("Seguridad");},
      blocks: [
        { kind: 'text', value: 'Tu contenido está protegido por reglas de acceso a nivel de fila: la base de datos sólo devuelve filas que te pertenecen, y esa comprobación ocurre en el servidor, no en la aplicación. Las claves de nuestros proveedores viven exclusivamente en el servidor y no se incluyen nunca en la aplicación que instalas.' },
        { kind: 'text', value: 'Ningún sistema es infalible. Si se produjera una brecha que afecte a tus derechos, te informaremos y lo notificaremos a la autoridad correspondiente en los plazos legalmente exigidos.' },
      ],
    },
    {
      get heading(){return uiText("Tus derechos");},
      blocks: [
        {
          kind: 'list',
          items: [
            'Acceso — saber qué datos tenemos sobre ti.',
            'Rectificación — tu perfil y tus preferencias son editables desde Ajustes.',
            'Portabilidad — puedes exportar proyectos y datos de cuenta. La exportación de cuenta incluye referencias de archivos remotos, no todos sus binarios; revisa las limitaciones y descarga también tus adjuntos.',
            'Supresión — eliminar tu cuenta y su contenido desde Ajustes.',
            'Oposición y limitación — oponerte a tratamientos concretos, como los avisos opcionales o la publicidad personalizada.',
            'Retirar el consentimiento cuando el tratamiento se base en él, sin que afecte a lo hecho antes.',
          ],
        },
        { kind: 'text', value: 'También puedes presentar una reclamación ante la autoridad de protección de datos de tu país.' },
      ],
    },
    {
      get heading(){return uiText("Menores");},
      blocks: [
        { kind: 'text', value: 'Scriptoria está dirigida a personas de 16 años o más. Si tienes 16 o 17 años, pueden ser necesarios el permiso y la intervención de tu representante legal según la legislación aplicable. Las herramientas de IA y la publicidad están sujetas además a requisitos específicos de sus proveedores.' },
      ],
    },
    {
      get heading(){return uiText("Cambios en esta política");},
      blocks: [
        { kind: 'text', value: 'Si cambiamos algo relevante publicaremos una versión nueva con su fecha y te lo comunicaremos dentro de la aplicación antes de que surta efecto. Guardamos constancia de qué versión aceptaste y cuándo, para poder decirte exactamente a qué diste tu conformidad.' },
      ],
    },
  ],
};
