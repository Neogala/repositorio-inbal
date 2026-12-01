import * as migration_20261007_001439_inicial from './20261007_001439_inicial';
import * as migration_20261007_003010_privacidad_media from './20261007_003010_privacidad_media';
import * as migration_20261007_003548_busqueda_trigramas from './20261007_003548_busqueda_trigramas';
import * as migration_20261007_004540_media_zoom from './20261007_004540_media_zoom';
import * as migration_20261007_173348_usuarios_activo from './20261007_173348_usuarios_activo';
import * as migration_20261022_023948_almacenamiento_s3 from './20261022_023948_almacenamiento_s3';
import * as migration_20261030_013214_campos_auditoria from './20261030_013214_campos_auditoria';
import * as migration_20261030_023946_disciplina_fondo_vida from './20261030_023946_disciplina_fondo_vida';
import * as migration_20261030_202658_vista_previa from './20261030_202658_vista_previa';
import * as migration_20261031_002332_textos_sitio from './20261031_002332_textos_sitio';
import * as migration_20261031_003116_curaduria_texto_capitulo from './20261031_003116_curaduria_texto_capitulo';
import * as migration_20261031_003429_acervos_editables from './20261031_003429_acervos_editables';
import * as migration_20261031_015152_video_obra from './20261031_015152_video_obra';
import * as migration_20261031_025231_galeria_obra from './20261031_025231_galeria_obra';
import * as migration_20261102_173338_revision_obra from './20261102_173338_revision_obra';
import * as migration_20261102_175257_propuesta_obra from './20261102_175257_propuesta_obra';
import * as migration_20261102_180839_bitacora from './20261102_180839_bitacora';
import * as migration_20261102_182956_obras_sin_bloqueo from './20261102_182956_obras_sin_bloqueo';
import * as migration_20261102_192800_cerrar_roles_publicos from './20261102_192800_cerrar_roles_publicos';
import * as migration_20261102_202024_acervos_usuario from './20261102_202024_acervos_usuario';
import * as migration_20261102_230000_subidas_imagen from './20261102_230000_subidas_imagen';
import * as migration_20261103_185434_dimensiones_obra from './20261103_185434_dimensiones_obra';
import * as migration_20261103_191036_catalogos from './20261103_191036_catalogos';
import * as migration_20261103_192127_roles_acervo from './20261103_192127_roles_acervo';
import * as migration_20261103_193828_importar_obras from './20261103_193828_importar_obras';
import * as migration_20261105_175049_bloques_acervo from './20261105_175049_bloques_acervo';
import * as migration_20261105_175947_permisos_uso_archivo from './20261105_175947_permisos_uso_archivo';
import * as migration_20261105_180546_textos_investigacion from './20261105_180546_textos_investigacion';
import * as migration_20261105_203555_obras_con_imagen_primero from './20261105_203555_obras_con_imagen_primero';
import * as migration_20261105_220656_origen_captura_manual from './20261105_220656_origen_captura_manual';
import * as migration_20261105_221923_cifras_automaticas from './20261105_221923_cifras_automaticas';
import * as migration_20261105_230942_documentos_pdf from './20261105_230942_documentos_pdf';
import * as migration_20261108_224352_contacto_curadurias from './20261108_224352_contacto_curadurias';
import * as migration_20261108_232310_papelera from './20261108_232310_papelera';
import * as migration_20261109_033150_paginas from './20261109_033150_paginas';
import * as migration_20261112_235635_pago_especie from './20261112_235635_pago_especie';
import * as migration_20261113_002809_exportar_excel from './20261113_002809_exportar_excel';
import * as migration_20261113_021518_sin_sigropam from './20261113_021518_sin_sigropam';
import * as migration_20261113_023243_exportar_por_usuario from './20261113_023243_exportar_por_usuario';
import * as migration_20261117_235900_pie_acerca_investigacion from './20261117_235900_pie_acerca_investigacion';
import * as migration_20261118_070000_menu_conexiones from './20261118_070000_menu_conexiones';
import * as migration_20261125_015832_campos_personalizados from './20261125_015832_campos_personalizados';
import * as migration_20261126_000000_por_confirmar_sin_imagen from './20261126_000000_por_confirmar_sin_imagen';
import * as migration_20261126_032757_ficha_localizacion from './20261126_032757_ficha_localizacion';

export const migrations = [
  {
    up: migration_20261007_001439_inicial.up,
    down: migration_20261007_001439_inicial.down,
    name: '20261007_001439_inicial',
  },
  {
    up: migration_20261007_003010_privacidad_media.up,
    down: migration_20261007_003010_privacidad_media.down,
    name: '20261007_003010_privacidad_media',
  },
  {
    up: migration_20261007_003548_busqueda_trigramas.up,
    down: migration_20261007_003548_busqueda_trigramas.down,
    name: '20261007_003548_busqueda_trigramas',
  },
  {
    up: migration_20261007_004540_media_zoom.up,
    down: migration_20261007_004540_media_zoom.down,
    name: '20261007_004540_media_zoom',
  },
  {
    up: migration_20261007_173348_usuarios_activo.up,
    down: migration_20261007_173348_usuarios_activo.down,
    name: '20261007_173348_usuarios_activo',
  },
  {
    up: migration_20261022_023948_almacenamiento_s3.up,
    down: migration_20261022_023948_almacenamiento_s3.down,
    name: '20261022_023948_almacenamiento_s3',
  },
  {
    up: migration_20261030_013214_campos_auditoria.up,
    down: migration_20261030_013214_campos_auditoria.down,
    name: '20261030_013214_campos_auditoria',
  },
  {
    up: migration_20261030_023946_disciplina_fondo_vida.up,
    down: migration_20261030_023946_disciplina_fondo_vida.down,
    name: '20261030_023946_disciplina_fondo_vida',
  },
  {
    up: migration_20261030_202658_vista_previa.up,
    down: migration_20261030_202658_vista_previa.down,
    name: '20261030_202658_vista_previa',
  },
  {
    up: migration_20261031_002332_textos_sitio.up,
    down: migration_20261031_002332_textos_sitio.down,
    name: '20261031_002332_textos_sitio',
  },
  {
    up: migration_20261031_003116_curaduria_texto_capitulo.up,
    down: migration_20261031_003116_curaduria_texto_capitulo.down,
    name: '20261031_003116_curaduria_texto_capitulo',
  },
  {
    up: migration_20261031_003429_acervos_editables.up,
    down: migration_20261031_003429_acervos_editables.down,
    name: '20261031_003429_acervos_editables',
  },
  {
    up: migration_20261031_015152_video_obra.up,
    down: migration_20261031_015152_video_obra.down,
    name: '20261031_015152_video_obra',
  },
  {
    up: migration_20261031_025231_galeria_obra.up,
    down: migration_20261031_025231_galeria_obra.down,
    name: '20261031_025231_galeria_obra',
  },
  {
    up: migration_20261102_173338_revision_obra.up,
    down: migration_20261102_173338_revision_obra.down,
    name: '20261102_173338_revision_obra',
  },
  {
    up: migration_20261102_175257_propuesta_obra.up,
    down: migration_20261102_175257_propuesta_obra.down,
    name: '20261102_175257_propuesta_obra',
  },
  {
    up: migration_20261102_180839_bitacora.up,
    down: migration_20261102_180839_bitacora.down,
    name: '20261102_180839_bitacora',
  },
  {
    up: migration_20261102_182956_obras_sin_bloqueo.up,
    down: migration_20261102_182956_obras_sin_bloqueo.down,
    name: '20261102_182956_obras_sin_bloqueo',
  },
  {
    up: migration_20261102_192800_cerrar_roles_publicos.up,
    down: migration_20261102_192800_cerrar_roles_publicos.down,
    name: '20261102_192800_cerrar_roles_publicos',
  },
  {
    up: migration_20261102_202024_acervos_usuario.up,
    down: migration_20261102_202024_acervos_usuario.down,
    name: '20261102_202024_acervos_usuario',
  },
  {
    up: migration_20261102_230000_subidas_imagen.up,
    down: migration_20261102_230000_subidas_imagen.down,
    name: '20261102_230000_subidas_imagen',
  },
  {
    up: migration_20261103_185434_dimensiones_obra.up,
    down: migration_20261103_185434_dimensiones_obra.down,
    name: '20261103_185434_dimensiones_obra',
  },
  {
    up: migration_20261103_191036_catalogos.up,
    down: migration_20261103_191036_catalogos.down,
    name: '20261103_191036_catalogos',
  },
  {
    up: migration_20261103_192127_roles_acervo.up,
    down: migration_20261103_192127_roles_acervo.down,
    name: '20261103_192127_roles_acervo',
  },
  {
    up: migration_20261103_193828_importar_obras.up,
    down: migration_20261103_193828_importar_obras.down,
    name: '20261103_193828_importar_obras',
  },
  {
    up: migration_20261105_175049_bloques_acervo.up,
    down: migration_20261105_175049_bloques_acervo.down,
    name: '20261105_175049_bloques_acervo',
  },
  {
    up: migration_20261105_175947_permisos_uso_archivo.up,
    down: migration_20261105_175947_permisos_uso_archivo.down,
    name: '20261105_175947_permisos_uso_archivo',
  },
  {
    up: migration_20261105_180546_textos_investigacion.up,
    down: migration_20261105_180546_textos_investigacion.down,
    name: '20261105_180546_textos_investigacion',
  },
  {
    up: migration_20261105_203555_obras_con_imagen_primero.up,
    down: migration_20261105_203555_obras_con_imagen_primero.down,
    name: '20261105_203555_obras_con_imagen_primero',
  },
  {
    up: migration_20261105_220656_origen_captura_manual.up,
    down: migration_20261105_220656_origen_captura_manual.down,
    name: '20261105_220656_origen_captura_manual',
  },
  {
    up: migration_20261105_221923_cifras_automaticas.up,
    down: migration_20261105_221923_cifras_automaticas.down,
    name: '20261105_221923_cifras_automaticas',
  },
  {
    up: migration_20261105_230942_documentos_pdf.up,
    down: migration_20261105_230942_documentos_pdf.down,
    name: '20261105_230942_documentos_pdf',
  },
  {
    up: migration_20261108_224352_contacto_curadurias.up,
    down: migration_20261108_224352_contacto_curadurias.down,
    name: '20261108_224352_contacto_curadurias',
  },
  {
    up: migration_20261108_232310_papelera.up,
    down: migration_20261108_232310_papelera.down,
    name: '20261108_232310_papelera',
  },
  {
    up: migration_20261109_033150_paginas.up,
    down: migration_20261109_033150_paginas.down,
    name: '20261109_033150_paginas',
  },
  {
    up: migration_20261112_235635_pago_especie.up,
    down: migration_20261112_235635_pago_especie.down,
    name: '20261112_235635_pago_especie',
  },
  {
    up: migration_20261113_002809_exportar_excel.up,
    down: migration_20261113_002809_exportar_excel.down,
    name: '20261113_002809_exportar_excel',
  },
  {
    up: migration_20261113_021518_sin_sigropam.up,
    down: migration_20261113_021518_sin_sigropam.down,
    name: '20261113_021518_sin_sigropam',
  },
  {
    up: migration_20261113_023243_exportar_por_usuario.up,
    down: migration_20261113_023243_exportar_por_usuario.down,
    name: '20261113_023243_exportar_por_usuario',
  },
  {
    up: migration_20261117_235900_pie_acerca_investigacion.up,
    down: migration_20261117_235900_pie_acerca_investigacion.down,
    name: '20261117_235900_pie_acerca_investigacion',
  },
  {
    up: migration_20261118_070000_menu_conexiones.up,
    down: migration_20261118_070000_menu_conexiones.down,
    name: '20261118_070000_menu_conexiones',
  },
  {
    up: migration_20261125_015832_campos_personalizados.up,
    down: migration_20261125_015832_campos_personalizados.down,
    name: '20261125_015832_campos_personalizados',
  },
  {
    up: migration_20261126_000000_por_confirmar_sin_imagen.up,
    down: migration_20261126_000000_por_confirmar_sin_imagen.down,
    name: '20261126_000000_por_confirmar_sin_imagen',
  },
  {
    up: migration_20261126_032757_ficha_localizacion.up,
    down: migration_20261126_032757_ficha_localizacion.down,
    name: '20261126_032757_ficha_localizacion'
  },
];
