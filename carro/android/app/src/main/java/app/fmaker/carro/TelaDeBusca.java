package app.fmaker.carro;

import androidx.annotation.NonNull;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.constraints.ConstraintManager;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.Row;
import androidx.car.app.model.SearchTemplate;
import androidx.car.app.model.Template;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** A busca no carro. O teclado e a lista são do Android Auto; andando, ele esconde o teclado e a lista continua. */
final class TelaDeBusca extends Screen implements SearchTemplate.SearchCallback {

    private final PaginaNoCarro pagina;
    private JSONArray achados;
    private int vez;

    TelaDeBusca(CarContext carro, PaginaNoCarro pagina) {
        super(carro);
        this.pagina = pagina;
        onSearchTextChanged("");
    }

    @NonNull
    @Override
    public Template onGetTemplate() {
        SearchTemplate.Builder modelo = new SearchTemplate.Builder(this).setHeaderAction(Action.BACK).setSearchHint("Rua, número ou lugar").setShowKeyboardByDefault(false);
        return (achados == null ? modelo.setLoading(true) : modelo.setItemList(lista())).build();
    }

    private ItemList lista() {
        ItemList.Builder lista = new ItemList.Builder().setNoItemsMessage("Nada com esse nome. Tente só parte dele.");
        int cabem = getCarContext().getCarService(ConstraintManager.class).getContentLimit(ConstraintManager.CONTENT_LIMIT_TYPE_LIST);
        for (int i = 0; i < Math.min(cabem, achados.length()); i++) {
            JSONObject a = achados.optJSONObject(i);
            Row.Builder linha = new Row.Builder().setTitle(a.optString("nome")).setOnClickListener(() -> escolher(a.optJSONObject("acao")));
            String detalhe = a.optString("detalhe");
            if (!detalhe.isEmpty()) linha.addText(detalhe);
            lista.addItem(linha.build());
        }
        return lista.build();
    }

    private void escolher(JSONObject acao) {
        if ("perto".equals(acao.optString("tipo"))) {
            perguntar(acao);
            return;
        }
        pagina.entregar(acao);
        getScreenManager().pop();
    }

    @Override
    public void onSearchTextChanged(@NonNull String texto) {
        try {
            perguntar(new JSONObject().put("tipo", "procurar").put("texto", texto));
        } catch (JSONException impossivel) {
            throw new IllegalStateException(impossivel);
        }
    }

    @Override
    public void onSearchSubmitted(@NonNull String texto) {
        onSearchTextChanged(texto);
    }

    private void perguntar(JSONObject pedido) {
        int esta = ++vez;
        pagina.perguntar(pedido, (resposta) -> {
            if (esta != vez) return; // já digitaram mais
            achados = resposta;
            invalidate();
        });
    }
}
