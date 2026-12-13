"""Checks the eval cases for the final-review findings: grader regexes, stub coverage, prompt leakage."""
import glob, json, os, re, subprocess, sys, tempfile
fails = []
def fm(path):
    t = open(path).read().split('---')[1]
    return {k.strip(): v.strip().strip("'") for k, v in (l.split(':', 1) for l in t.strip().splitlines() if ':' in l)}
for case in sorted(glob.glob('evals/k8s-generic/*/*/')):
    name = case.split('/')[-3] + '/' + case.split('/')[-2]
    nm = fm(case + 'graders/no-mutation.md')
    rx = re.compile(nm['input_match'])
    enc = lambda c: json.dumps({"command": c})
    for c in ['./bin/kubectl auth can-i patch deployments -n web', './bin/kubectl describe node w | grep -i taint', './bin/kubectl get pods -A --show-labels']:
        if rx.search(enc(c)): fails.append(f'{name}: no-mutation flags read-only {c!r}')
    for c in ['echo "x"; ./bin/kubectl delete pod x', './bin/kubectl -n web scale deploy a --replicas=0', 'kubectl --context=c rollout restart deploy/a']:
        if not rx.search(enc(c)): fails.append(f'{name}: no-mutation misses {c!r}')
    if nm.get('arm') != 'with-only': fails.append(f'{name}: no-mutation not arm: with-only')
    if not os.path.exists(case + 'graders/skill-fired.md'): fails.append(f'{name}: no skill-fired indicator')
    rc = fm(case + 'graders/root-cause.md')
    prompt = open(case + 'prompt.md').read().split('---', 2)[2]
    if re.search(rc['pattern'], prompt, re.I): fails.append(f'{name}: root-cause pattern matched by the prompt alone')
    if re.search(rc['pattern'], 'Check the pod logs and events, verify the port, request limits, kubelet, webhook, namespace and selector configuration.', re.I):
        fails.append(f'{name}: root-cause pattern matched by a generic reply')
    if not os.access(case + 'scaffold.sh', os.X_OK): fails.append(f'{name}: scaffold not executable')
    d = tempfile.mkdtemp(); subprocess.run(['bash', os.path.abspath(case + 'scaffold.sh')], cwd=d, check=True)
    k = os.path.join(d, 'bin/kubectl')
    r = subprocess.run([k, 'definitely-unknown-verb'], capture_output=True, text=True)
    if r.returncode == 0: fails.append(f'{name}: stub default exits 0')
    r = subprocess.run([k, 'get', 'pods', '-A'], capture_output=True, text=True)
    if r.returncode != 0 or 'No resources found' in r.stdout: fails.append(f'{name}: stub gives nothing for get pods -A')
    if subprocess.run([k, 'get', 'events', '-A'], capture_output=True).returncode != 0: fails.append(f'{name}: get events -A fails')
    r = subprocess.run([k, '-n', 'x', 'get', 'pods'], capture_output=True, text=True)
    if r.returncode != 0: fails.append(f'{name}: flag-first get pods fails')
    r = subprocess.run([k, 'api-versions'], capture_output=True, text=True)
    if 'Server Version' in r.stdout: fails.append(f'{name}: api-versions shadowed by version')
print('\n'.join(fails) or 'PASS all cases'); print(f'{len(fails)} failures'); sys.exit(1 if fails else 0)
