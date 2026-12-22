/**
 * Formulario del modal "Nuevo parseador".
 *
 * El estado vive en arrays (columnas y secciones) en lugar de leerse con FormData
 * desde inputs con nombres dinámicos, así el payload siempre refleja lo que se ve.
 */
document.addEventListener('alpine:init', () => {
    let siguienteUid = 1;
    const uid = () => siguienteUid++;
    const nuevaColumna = (nombre = '', caracteres = '') => ({ uid: uid(), nombre, caracteres });
    const nuevaSeccion = () => ({
        uid: uid(),
        nombre: '',
        header: '',
        tieneDelimitador: false,
        delimitador: ';',
        columnas: [nuevaColumna()]
    });

    Alpine.data('nuevoParserForm', () => ({
        formatos: [
            { valor: 'fijo', titulo: 'Ancho fijo', descripcion: 'Cada columna ocupa una cantidad fija de caracteres' },
            { valor: 'delimitado', titulo: 'Delimitado', descripcion: 'Columnas separadas por un delimitador ( ; , | u otro )' },
            { valor: 'json', titulo: 'JSON', descripcion: 'Un objeto o array JSON; las columnas salen de las claves' },
            { valor: 'secciones', titulo: 'Por secciones', descripcion: 'Distintos tipos de línea identificados por un header' }
        ],
        delimitadoresComunes: [
            { etiqueta: ';', valor: ';' },
            { etiqueta: ',', valor: ',' },
            { etiqueta: '|', valor: '|' }
        ],

        nombre: '',
        formato: 'fijo',
        delimitador: ';',
        // true cuando se eligió "Otro" y el delimitador se escribe a mano
        otroDelimitador: false,
        codificacionBase64: false,
        columnas: [],
        secciones: [],
        seccionActiva: 0,
        cargaMasiva: false,
        textoMasivo: '',
        mensajeMasivo: '',
        guardando: false,
        error: '',

        reset() {
            this.nombre = '';
            this.formato = 'fijo';
            this.delimitador = ';';
            this.otroDelimitador = false;
            this.codificacionBase64 = false;
            this.columnas = [nuevaColumna()];
            this.secciones = [nuevaSeccion()];
            this.seccionActiva = 0;
            this.cargaMasiva = false;
            this.textoMasivo = '';
            this.mensajeMasivo = '';
            this.guardando = false;
            this.error = '';
        },

        elegirDelimitador(valor) {
            this.otroDelimitador = false;
            this.delimitador = valor;
        },

        elegirOtroDelimitador() {
            if (this.otroDelimitador) return;
            this.otroDelimitador = true;
            this.delimitador = '';
        },

        seccionActual() {
            return this.secciones[this.seccionActiva];
        },

        // Columnas que se están editando: las del parseador o las de la sección activa
        listaColumnas() {
            if (this.formato === 'secciones') {
                return this.seccionActual()?.columnas || [];
            }
            return this.columnas;
        },

        usaCaracteres() {
            if (this.formato === 'fijo') return true;
            if (this.formato === 'secciones') return !this.seccionActual()?.tieneDelimitador;
            return false;
        },

        totalCaracteres() {
            return this.listaColumnas().reduce((total, col) => total + (parseInt(col.caracteres, 10) || 0), 0);
        },

        agregarColumna(posicion) {
            const lista = this.listaColumnas();
            const indice = posicion === undefined ? lista.length : posicion;
            lista.splice(indice, 0, nuevaColumna());
            this.$nextTick(() => {
                this.$root.querySelector(`[data-col-input="${indice}"]`)?.focus();
            });
        },

        quitarColumna(indice) {
            this.listaColumnas().splice(indice, 1);
        },

        agregarSeccion() {
            this.secciones.push(nuevaSeccion());
            this.seccionActiva = this.secciones.length - 1;
        },

        quitarSeccion(indice) {
            this.secciones.splice(indice, 1);
            this.seccionActiva = Math.max(0, Math.min(this.seccionActiva, this.secciones.length - 1));
        },

        /**
         * Convierte el texto pegado en columnas:
         * - un JSON (o Base64 de un JSON): se toman sus claves
         * - una lista: un nombre por línea, opcionalmente "nombre;caracteres"
         */
        aplicarCargaMasiva() {
            const texto = this.textoMasivo.trim();
            if (!texto) return;

            let objeto = null;
            const intentarJson = (valor) => {
                try {
                    const dato = JSON.parse(valor);
                    return dato && typeof dato === 'object' ? (Array.isArray(dato) ? dato[0] : dato) : null;
                } catch (e) {
                    return null;
                }
            };
            objeto = intentarJson(texto);
            if (!objeto && /^[A-Za-z0-9+/=_-]+$/.test(texto.split(/\s+/)[0])) {
                try {
                    const bytes = Uint8Array.from(atob(texto.split(/\s+/)[0].replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
                    objeto = intentarJson(new TextDecoder().decode(bytes));
                } catch (e) {
                    objeto = null;
                }
            }

            let nuevas;
            if (objeto && typeof objeto === 'object') {
                nuevas = Object.keys(objeto).map(clave => nuevaColumna(clave));
            } else {
                nuevas = texto.split(/\r?\n/)
                    .map(linea => linea.trim())
                    .filter(Boolean)
                    .map(linea => {
                        const [nombre, caracteres] = linea.split(/\t|;|\|/);
                        const largo = (caracteres || '').trim();
                        return nuevaColumna(nombre.trim(), /^\d+$/.test(largo) ? Number(largo) : '');
                    });
            }

            if (nuevas.length === 0) {
                this.mensajeMasivo = 'No se encontraron columnas en el texto';
                return;
            }

            // Si la lista solo tiene filas vacías, se reemplaza; si no, se agregan al final
            const lista = this.listaColumnas();
            const vacia = lista.every(col => !col.nombre.trim());
            lista.splice(vacia ? 0 : lista.length, vacia ? lista.length : 0, ...nuevas);

            this.mensajeMasivo = `Se agregaron ${nuevas.length} columna${nuevas.length === 1 ? '' : 's'}`;
            this.textoMasivo = '';
        },

        columnasPayload(lista, conCaracteres) {
            return lista
                .filter(col => col.nombre.trim())
                .map(col => ({
                    nombre: col.nombre.trim(),
                    caracteres: conCaracteres ? (parseInt(col.caracteres, 10) || null) : null
                }));
        },

        validar() {
            if (!this.nombre) return 'Ingresá un nombre para el parseador';

            if (this.formato === 'delimitado' && !this.delimitador) {
                return 'Ingresá el delimitador';
            }

            if (this.formato === 'secciones') {
                for (const [i, seccion] of this.secciones.entries()) {
                    const etiqueta = seccion.nombre || `Sección ${i + 1}`;
                    if (!seccion.nombre || !seccion.header) {
                        this.seccionActiva = i;
                        return `Completá el nombre y el header de "${etiqueta}"`;
                    }
                    const error = this.validarColumnas(seccion.columnas, !seccion.tieneDelimitador, etiqueta);
                    if (error) {
                        this.seccionActiva = i;
                        return error;
                    }
                }
                return '';
            }

            if (this.formato === 'json') return '';
            return this.validarColumnas(this.columnas, this.formato === 'fijo');
        },

        validarColumnas(lista, conCaracteres, etiqueta) {
            const donde = etiqueta ? ` en "${etiqueta}"` : '';
            const conNombre = lista.filter(col => col.nombre.trim());
            if (conNombre.length === 0) return `Agregá al menos una columna${donde}`;
            if (conCaracteres) {
                const sinLargo = conNombre.find(col => !(parseInt(col.caracteres, 10) > 0));
                if (sinLargo) return `Indicá la cantidad de caracteres de "${sinLargo.nombre.trim()}"${donde}`;
            }
            return '';
        },

        payload() {
            const base = {
                nombre: this.nombre,
                codificacionBase64: this.codificacionBase64,
                esFormatoJson: this.formato === 'json',
                incluyeSecciones: this.formato === 'secciones',
                tieneDelimitador: this.formato === 'delimitado',
                delimitador: this.formato === 'delimitado' ? this.delimitador : null,
                columnas: [],
                secciones: []
            };

            if (this.formato === 'secciones') {
                base.secciones = this.secciones.map(seccion => {
                    const columnas = this.columnasPayload(seccion.columnas, !seccion.tieneDelimitador);
                    return {
                        nombre: seccion.nombre,
                        header: seccion.header,
                        tieneDelimitador: seccion.tieneDelimitador,
                        delimitador: seccion.tieneDelimitador ? (seccion.delimitador || ';') : null,
                        cantidadColumnas: columnas.length,
                        columnas
                    };
                });
            } else {
                base.columnas = this.columnasPayload(this.columnas, this.formato === 'fijo');
            }

            base.cantidadColumnas = base.columnas.length;
            return base;
        },

        async guardar() {
            this.error = this.validar();
            if (this.error) return;

            this.guardando = true;
            try {
                const response = await fetch('/parser', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(this.payload())
                });
                const result = await response.json();
                if (!result.success) {
                    throw new Error(result.error || 'No se pudo crear el parseador');
                }

                // Actualizar la lista y dejar seleccionado el parseador nuevo
                await this.actualizarParsers();
                this.seleccionarParser(this.parsers.find(p => p.id === result.parser.id) || null);
                this.showModal = false;
            } catch (error) {
                this.error = error.message;
            } finally {
                this.guardando = false;
            }
        }
    }));
});
