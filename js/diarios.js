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

let diariosCache = [];
let diarioSelecionadoId = null;
let diarioEmEdicaoId = null;
let primeiraCarga = true;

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

    // Etapa 5: carregar os registros do dia aqui.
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
// Sair
// ---------------------------------------------------------------
document.getElementById("btn-sair").addEventListener("click", async () => {
    await supabaseClient.auth.signOut();
    window.location.href = "index.html";
});

carregarDiarios();