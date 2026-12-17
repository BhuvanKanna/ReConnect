# Store weights as float16 (half the file size) but compute in float32: each big weight gets a Cast back to
# float32, which onnxruntime folds away when the model loads, so speed and results stay those of float32.
import onnx, numpy as np, sys
from onnx import numpy_helper, helper, TensorProto
m = onnx.load(sys.argv[1]); g = m.graph
new_inits, casts = [], []
for init in g.initializer:
    a = numpy_helper.to_array(init)
    if a.dtype == np.float32 and a.size >= 1024:
        h = numpy_helper.from_array(a.astype(np.float16), init.name + "__f16")
        new_inits.append(h); casts.append(helper.make_node("Cast", [h.name], [init.name], to=TensorProto.FLOAT, name=init.name + "__cast"))
    else: new_inits.append(init)
del g.initializer[:]; g.initializer.extend(new_inits)
nodes = list(g.node); del g.node[:]; g.node.extend(casts + nodes)
onnx.checker.check_model(m); onnx.save(m, sys.argv[2]); print("saved", sys.argv[2])
