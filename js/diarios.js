// ---------------------------------------------------------------
// Proteção da página
// ---------------------------------------------------------------
async function protegerPagina() {
    const { data } = await supabaseClient.auth.getSession();
    if (!data.session) {
        window.location.href = "index.html";
        return;
    }
    document.getElementById("email-usuario").textContent =
        "Logado como: " + data.session.user.email;
}
protegerPagina();

// ---------------------------------------------------------------
// Elementos e estado
// ---------------------------------------------------------------
const selectDiarioEl = document.getElementById("select-diario");
const diarioAtualEl = document.getElementById("diario-atual");
const semDiariosEl = document.getElementById("sem-diarios");
const acoesDownloadEl = document.getElementById("diario-acoes-download");
const formularioDiarioEl = document.getElementById("formulario-diario");
const formDiarioEl = document.getElementById("form-diario");
const tipoDiarioEl = document.getElementById("diario-tipo");

const rotuloDataEl = document.getElementById("rotulo-data");
const horaRegistroEl = document.getElementById("registro-hora");
const formRegistroEl = document.getElementById("form-registro");
const listaRegistrosEl = document.getElementById("lista-registros");
const resumoDiaEl = document.getElementById("resumo-dia");
const detalhesOpcionaisEl = document.getElementById("detalhes-opcionais");
const formularioExercicioEl = document.getElementById("formulario-exercicio");
const formExercicioEl = document.getElementById("form-exercicio");

let diariosCache = [];
let diarioSelecionadoId = null;
let diarioEmEdicaoId = null;
let primeiraCarga = true;

let dataAtual = new Date();
let registrosCache = [];
let registroEmEdicaoId = null;
let ultimaBuscaRegistros = 0;
let exerciciosCache = [];
let exercicioEmEdicaoId = null;
let registrosCarregados = { diarioId: null, dataISO: null };

const CATEGORIAS_DIETA = ["Café da manhã", "Lanche da manhã", "Almoço", "Lanche da tarde", "Jantar", "Ceia"];

// Lembra o último diário aberto neste navegador. É só uma conveniência:
// se o armazenamento não estiver disponível, a página funciona sem ele.
const CHAVE_DIARIO = "diario_selecionado";

function lerDiarioSalvo() {
    try {
        return localStorage.getItem(CHAVE_DIARIO);
    } catch (e) {
        return null;
    }
}

function guardarDiarioSelecionado(id) {
    try {
        if (id) localStorage.setItem(CHAVE_DIARIO, id);
        else localStorage.removeItem(CHAVE_DIARIO);
    } catch (e) {
        // sem armazenamento: segue sem lembrar
    }
}

function mostrarDiarioAtual(visivel) {
    diarioAtualEl.classList.toggle("oculto", !visivel);
    acoesDownloadEl.classList.toggle("oculto", !visivel);
}

// ---------------------------------------------------------------
// Carregar diários
// ---------------------------------------------------------------
async function carregarDiarios() {
    const { data, error } = await supabaseClient
        .from("diarios")
        .select("*")
        .order("created_at", { ascending: true });

    if (error) {
        console.log(error);
        return;
    }

    diariosCache = data;

    if (data.length === 0) {
        selectDiarioEl.innerHTML = "";
        diarioSelecionadoId = null;
        mostrarDiarioAtual(false);
        semDiariosEl.classList.remove("oculto");
        return;
    }

    semDiariosEl.classList.add("oculto");
    const opcaoPlaceholder = '<option value="">Selecione um diário...</option>';
    selectDiarioEl.innerHTML = opcaoPlaceholder + data.map((d) =>
        `<option value="${d.id}">${escapeHtml(d.nome)}</option>`
    ).join("");

    // Só na primeira carga da página: abre o último diário usado ou, se só
    // existe um, ele mesmo. Depois de excluir, nenhum abre sozinho.
    if (primeiraCarga && !diarioSelecionadoId) {
        diarioSelecionadoId = lerDiarioSalvo();
        if (!diarioSelecionadoId && data.length === 1) diarioSelecionadoId = data[0].id;
    }
    primeiraCarga = false;

    if (!data.find((d) => d.id === diarioSelecionadoId)) {
        diarioSelecionadoId = null;
        guardarDiarioSelecionado(null);
        selectDiarioEl.value = "";
        mostrarDiarioAtual(false);
        return;
    }

    selectDiarioEl.value = diarioSelecionadoId;
    abrirDiario();
}

function abrirDiario() {
    const diario = diariosCache.find((d) => d.id === diarioSelecionadoId);
    if (!diario) return;

    guardarDiarioSelecionado(diario.id);
    mostrarDiarioAtual(true);

    // Os campos de calorias e macros só existem em diário do tipo dieta.
    document.getElementById("campos-dieta").classList.toggle("oculto", diario.tipo !== "dieta");

    registroEmEdicaoId = null;
    fecharFormularioExercicio();
    prepararFormularioRegistro();
    carregarRegistros();
    carregarSugestoesExercicios();
}

selectDiarioEl.addEventListener("change", () => {
    diarioSelecionadoId = selectDiarioEl.value || null;

    if (!diarioSelecionadoId) {
        guardarDiarioSelecionado(null);
        mostrarDiarioAtual(false);
        return;
    }

    abrirDiario();
});

// ---------------------------------------------------------------
// Criar / editar / excluir diário
// ---------------------------------------------------------------
document.getElementById("btn-novo-diario").addEventListener("click", () => {
    diarioEmEdicaoId = null;
    formDiarioEl.reset();
    tipoDiarioEl.disabled = false;
    document.getElementById("titulo-form-diario").textContent = "Novo diário";
    document.getElementById("btn-salvar-diario").textContent = "Criar";
    formularioDiarioEl.classList.remove("oculto");
});

document.getElementById("btn-editar-diario").addEventListener("click", () => {
    const diario = diariosCache.find((d) => d.id === diarioSelecionadoId);
    if (!diario) {
        alert("Selecione um diário para editar.");
        return;
    }

    diarioEmEdicaoId = diario.id;
    document.getElementById("diario-nome").value = diario.nome;
    // O tipo é escolhido na criação e não muda depois.
    tipoDiarioEl.value = diario.tipo;
    tipoDiarioEl.disabled = true;
    document.getElementById("titulo-form-diario").textContent = "Editar diário";
    document.getElementById("btn-salvar-diario").textContent = "Salvar";
    formularioDiarioEl.classList.remove("oculto");
});

document.getElementById("btn-cancelar-diario").addEventListener("click", () => {
    diarioEmEdicaoId = null;
    formularioDiarioEl.classList.add("oculto");
});

formDiarioEl.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const nome = document.getElementById("diario-nome").value.trim();
    if (!nome) {
        alert("Informe o nome do diário.");
        return;
    }

    let resultado;
    if (diarioEmEdicaoId) {
        resultado = await supabaseClient
            .from("diarios")
            .update({ nome })
            .eq("id", diarioEmEdicaoId)
            .select()
            .single();
    } else {
        resultado = await supabaseClient
            .from("diarios")
            .insert({ nome, tipo: tipoDiarioEl.value })
            .select()
            .single();
    }

    if (resultado.error) {
        alert("Erro ao salvar diário: " + resultado.error.message);
        return;
    }

    formularioDiarioEl.classList.add("oculto");
    diarioSelecionadoId = resultado.data.id;
    diarioEmEdicaoId = null;
    await carregarDiarios();
});

document.getElementById("btn-excluir-diario").addEventListener("click", async () => {
    if (!diarioSelecionadoId) return;
    const confirmar = confirm("Excluir este diário e todos os registros e exercícios dele? Não dá para desfazer.");
    if (!confirmar) return;

    const { error } = await supabaseClient.from("diarios").delete().eq("id", diarioSelecionadoId);
    if (error) {
        alert("Erro ao excluir: " + error.message);
        return;
    }

    diarioSelecionadoId = null;
    diarioEmEdicaoId = null;
    guardarDiarioSelecionado(null);
    formularioDiarioEl.classList.add("oculto");
    await carregarDiarios();
});

// ---------------------------------------------------------------
// Datas (sempre no fuso local, nunca por toISOString)
// ---------------------------------------------------------------
function formatarDataISO(date) {
    const ano = date.getFullYear();
    const mes = String(date.getMonth() + 1).padStart(2, "0");
    const dia = String(date.getDate()).padStart(2, "0");
    return `${ano}-${mes}-${dia}`;
}

function rotuloDoDia() {
    return dataAtual.toLocaleDateString("pt-BR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
    });
}

function atualizarRotuloDia() {
    rotuloDataEl.textContent = rotuloDoDia();
}

function mudarDia(dias) {
    const nova = new Date(dataAtual);
    nova.setDate(nova.getDate() + dias);
    dataAtual = nova;
    registroEmEdicaoId = null;
    fecharFormularioExercicio();
    prepararFormularioRegistro();
    carregarRegistros();
}

document.getElementById("btn-anterior").addEventListener("click", () => mudarDia(-1));
document.getElementById("btn-proximo").addEventListener("click", () => mudarDia(1));
document.getElementById("btn-hoje").addEventListener("click", () => {
    dataAtual = new Date();
    registroEmEdicaoId = null;
    fecharFormularioExercicio();
    prepararFormularioRegistro();
    carregarRegistros();
});

// ---------------------------------------------------------------
// Formulário de registro
// ---------------------------------------------------------------
function formatarHoraInteira(hora) {
    return String(hora).padStart(2, "0") + "h";
}

function preencherOpcoesDeHora() {
    if (horaRegistroEl.options.length > 0) return;
    let opcoes = "";
    for (let h = 0; h <= 23; h++) {
        opcoes += `<option value="${h}">${formatarHoraInteira(h)}</option>`;
    }
    horaRegistroEl.innerHTML = opcoes;
}

function diarioSelecionado() {
    return diariosCache.find((d) => d.id === diarioSelecionadoId);
}

function preencherSugestoesDeCategoria() {
    const diario = diarioSelecionado();
    const nomes = new Set(diario && diario.tipo === "dieta" ? CATEGORIAS_DIETA : []);
    registrosCache.forEach((r) => {
        if (r.categoria) nomes.add(r.categoria);
    });
    document.getElementById("sugestoes-categoria").innerHTML =
        [...nomes].map((n) => `<option value="${escapeHtml(n)}">`).join("");
}

// Deixa o formulário pronto para um registro novo (hora atual, campos vazios).
function prepararFormularioRegistro() {
    preencherOpcoesDeHora();
    formRegistroEl.reset();
    horaRegistroEl.value = String(new Date().getHours());
    detalhesOpcionaisEl.open = false;
    document.getElementById("registro-id").value = "";
    document.getElementById("titulo-form-registro").textContent = "Novo registro";
    document.getElementById("btn-salvar-registro").textContent = "Salvar";
    document.getElementById("btn-cancelar-registro").classList.add("oculto");
}

function numeroOuNulo(id) {
    const texto = document.getElementById(id).value.trim();
    if (texto === "") return null;
    const numero = Number(texto);
    return Number.isFinite(numero) && numero >= 0 ? numero : null;
}

document.getElementById("btn-cancelar-registro").addEventListener("click", () => {
    registroEmEdicaoId = null;
    prepararFormularioRegistro();
});

formRegistroEl.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    if (!diarioSelecionadoId) return;

    const titulo = document.getElementById("registro-titulo").value.trim();
    if (!titulo) {
        alert("Informe o que foi registrado.");
        return;
    }

    const dados = {
        data: formatarDataISO(dataAtual),
        hora: parseInt(horaRegistroEl.value, 10),
        titulo,
        categoria: document.getElementById("registro-categoria").value.trim() || null,
        observacao: document.getElementById("registro-observacao").value.trim() || null,
    };

    // Calorias e macros só existem em diário do tipo dieta.
    const diario = diarioSelecionado();
    if (diario && diario.tipo === "dieta") {
        dados.calorias = numeroOuNulo("registro-calorias");
        dados.proteinas_g = numeroOuNulo("registro-proteinas");
        dados.carboidratos_g = numeroOuNulo("registro-carboidratos");
        dados.gorduras_g = numeroOuNulo("registro-gorduras");
    }

    let resultado;
    if (registroEmEdicaoId) {
        resultado = await supabaseClient
            .from("diario_registros")
            .update(dados)
            .eq("id", registroEmEdicaoId);
    } else {
        resultado = await supabaseClient
            .from("diario_registros")
            .insert({ ...dados, diario_id: diarioSelecionadoId });
    }

    if (resultado.error) {
        alert("Erro ao salvar registro: " + resultado.error.message);
        return;
    }

    registroEmEdicaoId = null;
    prepararFormularioRegistro();
    await carregarRegistros();
});

// ---------------------------------------------------------------
// Carregar e mostrar os registros do dia
// ---------------------------------------------------------------
async function carregarRegistros() {
    atualizarRotuloDia();
    if (!diarioSelecionadoId) return;

    // Se o usuário trocar de dia ou de diário rápido, só a última busca vale.
    const minhaBusca = ++ultimaBuscaRegistros;
    const idDoDiario = diarioSelecionadoId;
    const ehTreino = diarioEhTreino();
    const dataISO = formatarDataISO(dataAtual);

    const { data, error } = await supabaseClient
        .from("diario_registros")
        .select("*")
        .eq("diario_id", idDoDiario)
        .eq("data", dataISO)
        .order("hora", { ascending: true })
        .order("created_at", { ascending: true });

    if (minhaBusca !== ultimaBuscaRegistros) return;

    if (error) {
        console.log(error);
        listaRegistrosEl.innerHTML = "Erro ao carregar registros.";
        return;
    }

    // Em diário de treino, busca também os exercícios desses registros.
    let exercicios = [];
    if (ehTreino && data.length > 0) {
        const busca = await supabaseClient
            .from("diario_exercicios")
            .select("*")
            .in("registro_id", data.map((r) => r.id))
            .order("created_at", { ascending: true });

        if (minhaBusca !== ultimaBuscaRegistros) return;

        if (busca.error) {
            console.log(busca.error);
            listaRegistrosEl.innerHTML = "Erro ao carregar exercícios.";
            return;
        }
        exercicios = busca.data;
    }

    registrosCache = data;
    exerciciosCache = exercicios;
    registrosCarregados = { diarioId: idDoDiario, dataISO };
    preencherSugestoesDeCategoria();
    renderizarRegistros();
}

function formatarNumero(n) {
    return Number(n).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

function descreverMacros(r) {
    const partes = [];
    if (r.calorias !== null) partes.push(`${formatarNumero(r.calorias)} kcal`);
    if (r.proteinas_g !== null) partes.push(`P ${formatarNumero(r.proteinas_g)} g`);
    if (r.carboidratos_g !== null) partes.push(`C ${formatarNumero(r.carboidratos_g)} g`);
    if (r.gorduras_g !== null) partes.push(`G ${formatarNumero(r.gorduras_g)} g`);
    return partes.join(" · ");
}

// Soma só o que foi preenchido; "semCalorias" conta os registros que ficaram de fora.
function totaisDieta() {
    const soma = (campo) => registrosCache.reduce((acc, r) => acc + (r[campo] === null ? 0 : Number(r[campo])), 0);
    const comValor = (campo) => registrosCache.filter((r) => r[campo] !== null).length;

    const partes = [];
    if (comValor("calorias") > 0) partes.push(`${formatarNumero(soma("calorias"))} kcal`);
    if (comValor("proteinas_g") > 0) partes.push(`P ${formatarNumero(soma("proteinas_g"))} g`);
    if (comValor("carboidratos_g") > 0) partes.push(`C ${formatarNumero(soma("carboidratos_g"))} g`);
    if (comValor("gorduras_g") > 0) partes.push(`G ${formatarNumero(soma("gorduras_g"))} g`);

    return { texto: partes.join(" · "), semCalorias: registrosCache.length - comValor("calorias") };
}

function avisoSemCalorias(quantidade) {
    return `${quantidade} ${quantidade === 1 ? "registro sem calorias não entrou" : "registros sem calorias não entraram"} na soma`;
}

function renderizarResumo() {
    const diario = diarioSelecionado();
    const total = registrosCache.length;

    if (total === 0) {
        resumoDiaEl.textContent = "Nenhum registro neste dia.";
        return;
    }

    if (!diario || diario.tipo !== "dieta") {
        let texto = `${total} ${total === 1 ? "registro" : "registros"} neste dia`;
        const qtdExercicios = exerciciosCache.length;
        if (diario && diario.tipo === "treino" && qtdExercicios > 0) {
            texto += `, com ${qtdExercicios} ${qtdExercicios === 1 ? "exercício" : "exercícios"}`;
        }
        resumoDiaEl.textContent = texto + ".";
        return;
    }

    const totais = totaisDieta();

    let texto = `${total} ${total === 1 ? "registro" : "registros"} neste dia.`;
    if (totais.texto) {
        texto += ` Total: ${totais.texto}`;
        // O total só soma o que foi preenchido: avisa quando falta valor.
        if (totais.semCalorias > 0) texto += ` (${avisoSemCalorias(totais.semCalorias)})`;
    }
    resumoDiaEl.textContent = texto;
}

function renderizarRegistros() {
    renderizarResumo();
    const ehTreino = diarioEhTreino();

    if (registrosCache.length === 0) {
        listaRegistrosEl.innerHTML = "";
        return;
    }

    listaRegistrosEl.innerHTML = "";
    registrosCache.forEach((r) => {
        const macros = descreverMacros(r);
        const exercicios = ehTreino ? htmlExercicios(r) : "";
        const item = document.createElement("div");
        item.className = "item-compromisso";
        item.innerHTML = `
            <strong>${formatarHoraInteira(r.hora)}</strong>
            - ${escapeHtml(r.titulo)}
            ${r.categoria ? `<em>(${escapeHtml(r.categoria)})</em>` : ""}
            ${macros ? `<div class="registro-detalhe">${escapeHtml(macros)}</div>` : ""}
            ${r.observacao ? `<div class="registro-detalhe">${escapeHtml(r.observacao)}</div>` : ""}
            <button type="button" class="btn-editar" data-id="${r.id}">Editar</button>
            <button type="button" class="btn-excluir" data-id="${r.id}">Excluir</button>
            ${exercicios}
        `;
        listaRegistrosEl.appendChild(item);
    });
}

function textoOuVazio(valor) {
    return valor === null || valor === undefined ? "" : String(valor);
}

function editarRegistro(id) {
    const r = registrosCache.find((x) => x.id === id);
    if (!r) return;

    registroEmEdicaoId = r.id;
    document.getElementById("registro-id").value = r.id;
    horaRegistroEl.value = String(r.hora);
    document.getElementById("registro-titulo").value = r.titulo;
    document.getElementById("registro-categoria").value = textoOuVazio(r.categoria);
    document.getElementById("registro-calorias").value = textoOuVazio(r.calorias);
    document.getElementById("registro-proteinas").value = textoOuVazio(r.proteinas_g);
    document.getElementById("registro-carboidratos").value = textoOuVazio(r.carboidratos_g);
    document.getElementById("registro-gorduras").value = textoOuVazio(r.gorduras_g);
    document.getElementById("registro-observacao").value = textoOuVazio(r.observacao);

    const temDetalhes = r.observacao || r.calorias !== null || r.proteinas_g !== null
        || r.carboidratos_g !== null || r.gorduras_g !== null;
    detalhesOpcionaisEl.open = Boolean(temDetalhes);

    document.getElementById("titulo-form-registro").textContent = "Editar registro";
    document.getElementById("btn-salvar-registro").textContent = "Salvar alterações";
    document.getElementById("btn-cancelar-registro").classList.remove("oculto");
    document.getElementById("formulario-registro").scrollIntoView({ behavior: "smooth", block: "center" });
}

async function excluirRegistro(id) {
    const confirmar = confirm("Excluir este registro? Não dá para desfazer.");
    if (!confirmar) return;

    const { error } = await supabaseClient.from("diario_registros").delete().eq("id", id);
    if (error) {
        alert("Erro ao excluir: " + error.message);
        return;
    }

    if (registroEmEdicaoId === id) {
        registroEmEdicaoId = null;
        prepararFormularioRegistro();
    }
    if (document.getElementById("exercicio-registro-id").value === id) {
        fecharFormularioExercicio();
    }
    await carregarRegistros();
}

// ---------------------------------------------------------------
// Exercícios (só em diário do tipo treino)
// ---------------------------------------------------------------
function diarioEhTreino() {
    const diario = diarioSelecionado();
    return Boolean(diario && diario.tipo === "treino");
}

function htmlExercicios(registro) {
    const lista = exerciciosCache.filter((e) => e.registro_id === registro.id);
    let tabela = "";

    if (lista.length > 0) {
        const linhas = lista.map((e) => `
            <tr>
                <td>${escapeHtml(e.exercicio)}</td>
                <td>${e.carga_kg === null ? "—" : formatarNumero(e.carga_kg) + " kg"}</td>
                <td>${e.series === null ? "—" : e.series}</td>
                <td>${e.repeticoes === null ? "—" : e.repeticoes}</td>
                <td class="acoes-exercicio">
                    <button type="button" class="btn-editar-exercicio" data-exercicio-id="${e.id}" aria-label="Editar exercício" title="Editar">✎</button>
                    <button type="button" class="btn-excluir-exercicio" data-exercicio-id="${e.id}" aria-label="Excluir exercício" title="Excluir">✕</button>
                </td>
            </tr>`).join("");

        tabela = `
            <table class="tabela-exercicios">
                <thead>
                    <tr><th>Exercício</th><th>Carga</th><th>Séries</th><th>Reps</th><th></th></tr>
                </thead>
                <tbody>${linhas}</tbody>
            </table>`;
    }

    return tabela + `<button type="button" class="btn-add-exercicio" data-registro-id="${registro.id}">+ exercício</button>`;
}

// Os nomes já usados em treinos anteriores viram sugestões ao digitar.
async function carregarSugestoesExercicios() {
    const sugestoesEl = document.getElementById("sugestoes-exercicio");
    if (!diarioEhTreino()) {
        sugestoesEl.innerHTML = "";
        return;
    }

    const { data, error } = await supabaseClient
        .from("diario_exercicios")
        .select("exercicio")
        .order("created_at", { ascending: false })
        .limit(500);

    if (error) {
        console.log(error);
        return;
    }
    if (!diarioEhTreino()) return;

    const nomes = [...new Set(data.map((e) => e.exercicio))];
    sugestoesEl.innerHTML = nomes.map((n) => `<option value="${escapeHtml(n)}">`).join("");
}

function fecharFormularioExercicio() {
    exercicioEmEdicaoId = null;
    formExercicioEl.reset();
    document.getElementById("exercicio-id").value = "";
    document.getElementById("exercicio-registro-id").value = "";
    formularioExercicioEl.classList.add("oculto");
}

function abrirFormularioExercicio(registroId, exercicio = null) {
    const registro = registrosCache.find((r) => r.id === registroId);
    if (!registro) return;

    formExercicioEl.reset();
    exercicioEmEdicaoId = exercicio ? exercicio.id : null;
    document.getElementById("exercicio-id").value = exercicio ? exercicio.id : "";
    document.getElementById("exercicio-registro-id").value = registro.id;

    if (exercicio) {
        document.getElementById("exercicio-nome").value = exercicio.exercicio;
        document.getElementById("exercicio-carga").value = textoOuVazio(exercicio.carga_kg);
        document.getElementById("exercicio-series").value = textoOuVazio(exercicio.series);
        document.getElementById("exercicio-repeticoes").value = textoOuVazio(exercicio.repeticoes);
    }

    const rotulo = `${formatarHoraInteira(registro.hora)} ${registro.titulo}`;
    document.getElementById("titulo-form-exercicio").textContent =
        (exercicio ? "Editar exercício" : "Novo exercício") + " — " + rotulo;
    document.getElementById("btn-salvar-exercicio").textContent = exercicio ? "Salvar alterações" : "Salvar exercício";
    document.getElementById("btn-cancelar-exercicio").textContent = exercicio ? "Cancelar" : "Fechar";

    formularioExercicioEl.classList.remove("oculto");
    formularioExercicioEl.scrollIntoView({ behavior: "smooth", block: "center" });
    document.getElementById("exercicio-nome").focus({ preventScroll: true });
}

function lerNumeroOpcional(id, apenasInteiro) {
    const texto = document.getElementById(id).value.trim();
    if (texto === "") return { valor: null, valido: true };

    const numero = Number(texto);
    const valido = Number.isFinite(numero) && numero >= 0 && (!apenasInteiro || (Number.isInteger(numero) && numero <= 32767));
    return { valor: valido ? numero : null, valido };
}

document.getElementById("btn-cancelar-exercicio").addEventListener("click", fecharFormularioExercicio);

formExercicioEl.addEventListener("submit", async (evento) => {
    evento.preventDefault();

    const registroId = document.getElementById("exercicio-registro-id").value;
    if (!registroId) return;

    const nome = document.getElementById("exercicio-nome").value.trim();
    if (!nome) {
        alert("Informe o nome do exercício.");
        return;
    }

    const carga = lerNumeroOpcional("exercicio-carga", false);
    const series = lerNumeroOpcional("exercicio-series", true);
    const repeticoes = lerNumeroOpcional("exercicio-repeticoes", true);
    if (!carga.valido || !series.valido || !repeticoes.valido) {
        alert("Confira os números: carga, séries e repetições não podem ser negativos, e séries e repetições devem ser inteiros.");
        return;
    }

    const dados = {
        exercicio: nome,
        carga_kg: carga.valor,
        series: series.valor,
        repeticoes: repeticoes.valor,
    };

    const editando = Boolean(exercicioEmEdicaoId);
    let resultado;
    if (editando) {
        resultado = await supabaseClient
            .from("diario_exercicios")
            .update(dados)
            .eq("id", exercicioEmEdicaoId);
    } else {
        resultado = await supabaseClient
            .from("diario_exercicios")
            .insert({ ...dados, registro_id: registroId });
    }

    if (resultado.error) {
        alert("Erro ao salvar exercício: " + resultado.error.message);
        return;
    }

    if (editando) {
        fecharFormularioExercicio();
    } else {
        // Continua aberto para o próximo exercício do mesmo treino.
        formExercicioEl.reset();
        document.getElementById("exercicio-registro-id").value = registroId;
        document.getElementById("exercicio-nome").focus({ preventScroll: true });
    }

    await carregarRegistros();
    carregarSugestoesExercicios();
});

function editarExercicio(id) {
    const exercicio = exerciciosCache.find((e) => e.id === id);
    if (exercicio) abrirFormularioExercicio(exercicio.registro_id, exercicio);
}

async function excluirExercicio(id) {
    const confirmar = confirm("Excluir este exercício? Não dá para desfazer.");
    if (!confirmar) return;

    const { error } = await supabaseClient.from("diario_exercicios").delete().eq("id", id);
    if (error) {
        alert("Erro ao excluir: " + error.message);
        return;
    }

    if (exercicioEmEdicaoId === id) fecharFormularioExercicio();
    await carregarRegistros();
}

listaRegistrosEl.addEventListener("click", (evento) => {
    const botao = evento.target.closest("button");
    if (!botao) return;

    if (botao.dataset.id) {
        if (botao.classList.contains("btn-editar")) editarRegistro(botao.dataset.id);
        if (botao.classList.contains("btn-excluir")) excluirRegistro(botao.dataset.id);
        return;
    }

    if (botao.classList.contains("btn-add-exercicio")) abrirFormularioExercicio(botao.dataset.registroId);
    if (botao.classList.contains("btn-editar-exercicio")) editarExercicio(botao.dataset.exercicioId);
    if (botao.classList.contains("btn-excluir-exercicio")) excluirExercicio(botao.dataset.exercicioId);
});

// ---------------------------------------------------------------
// Baixar o dia (.txt)
// ---------------------------------------------------------------
function descreverExercicio(e) {
    const partes = [e.exercicio];
    if (e.carga_kg !== null) partes.push(`${formatarNumero(e.carga_kg)} kg`);
    if (e.series !== null && e.repeticoes !== null) partes.push(`${e.series} x ${e.repeticoes}`);
    else if (e.series !== null) partes.push(`${e.series} ${e.series === 1 ? "série" : "séries"}`);
    else if (e.repeticoes !== null) partes.push(`${e.repeticoes} ${e.repeticoes === 1 ? "repetição" : "repetições"}`);
    return partes.join(" - ");
}

function montarTextoDoDia(diario) {
    const linhas = [`${diario.nome} — ${rotuloDoDia()}`, ""];

    registrosCache.forEach((r) => {
        linhas.push(`${formatarHoraInteira(r.hora)} - ${r.titulo}${r.categoria ? ` (${r.categoria})` : ""}`);

        const macros = descreverMacros(r);
        if (macros) linhas.push(`    ${macros}`);
        if (r.observacao) linhas.push(`    Obs: ${r.observacao}`);

        if (diario.tipo === "treino") {
            exerciciosCache
                .filter((e) => e.registro_id === r.id)
                .forEach((e) => linhas.push(`    - ${descreverExercicio(e)}`));
        }
        linhas.push("");
    });

    if (diario.tipo === "dieta") {
        const totais = totaisDieta();
        if (totais.texto) {
            let linhaTotal = `Total: ${totais.texto}`;
            if (totais.semCalorias > 0) linhaTotal += ` (${avisoSemCalorias(totais.semCalorias)})`;
            linhas.push(linhaTotal);
        }
    }

    return linhas.join("\n").trimEnd() + "\n";
}

// Tira do nome do diário os caracteres que o Windows não aceita em nome de arquivo.
function nomeSeguroDeArquivo(nome) {
    return nome.replace(/[\\/:*?"<>|]/g, "-").trim() || "diario";
}

document.getElementById("btn-baixar-dia").addEventListener("click", () => {
    const diario = diarioSelecionado();
    if (!diario) return;

    // Se o dia ainda está carregando, os registros na tela podem ser de outro dia.
    const dataISO = formatarDataISO(dataAtual);
    if (registrosCarregados.diarioId !== diario.id || registrosCarregados.dataISO !== dataISO) {
        alert("Aguarde o dia terminar de carregar e tente de novo.");
        return;
    }

    if (registrosCache.length === 0) {
        alert("Não há registros neste dia para baixar.");
        return;
    }

    baixarArquivo(
        `${nomeSeguroDeArquivo(diario.nome)} - ${dataISO}.txt`,
        montarTextoDoDia(diario),
        "text/plain;charset=utf-8"
    );
});

// ---------------------------------------------------------------
// Sair
// ---------------------------------------------------------------
document.getElementById("btn-sair").addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "index.html";
});

carregarDiarios();