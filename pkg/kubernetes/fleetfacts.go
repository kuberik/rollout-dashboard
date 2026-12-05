package kubernetes

import (
	"context"
	"sort"
	"strconv"
	"strings"
	"time"

	appsv1 "k8s.io/api/apps/v1"
	metav1 "k8s.io/apimachinery/pkg/apis/meta/v1"

	kustomizev1 "github.com/fluxcd/kustomize-controller/api/v1"
)

// FleetFacts is what one cluster can say about itself for GET
// /api/fleet/clusters. Every field is optional: a read this dashboard's
// service account may not make (nodes, discovery, Flux) leaves its field
// unset and is named in Unavailable, never filled with a guess.
type FleetFacts struct {
	// K8s is the apiserver's version (discovery), e.g. "v1.31.4".
	K8s string `json:"k8s,omitempty"`
	// Flux is flux-system's controller version (the app.kubernetes.io/version
	// label, else the image tag of kustomize-controller).
	Flux string `json:"flux,omitempty"`
	// FluxSuspended is true when any Kustomization has spec.suspend set.
	// Nil when Kustomizations could not be read.
	FluxSuspended *bool `json:"fluxSuspended,omitempty"`
	// Kuberik is the rollout-controller Deployment's image tag.
	Kuberik string `json:"kuberik,omitempty"`
	// Nodes is the node count; nil when nodes could not be listed.
	Nodes *int `json:"nodes,omitempty"`
	// Region is the node label topology.kubernetes.io/region, else unset.
	Region string `json:"region,omitempty"`
	// Provider is the scheme of the first node's spec.providerID ("aws",
	// "kind", "gce", ...), else unset.
	Provider string `json:"provider,omitempty"`
	// LastContact is when these facts were read (RFC 3339); unset when no read
	// at all succeeded.
	LastContact string `json:"lastContact,omitempty"`
	// Unavailable names the facts that could not be read ("k8s", "nodes",
	// "flux", "kustomizations", "kuberik"), whatever the reason (RBAC, an
	// absent Flux). Omitted when everything answered.
	Unavailable []string `json:"unavailable,omitempty"`
}

// ReadFleetFacts reads this cluster's facts with the client's own identity.
// Never fails as a whole: each read degrades to an Unavailable entry.
func (c *Client) ReadFleetFacts(ctx context.Context, now time.Time) FleetFacts {
	var f FleetFacts
	ok := false
	miss := func(what string) { f.Unavailable = append(f.Unavailable, what) }

	if cs := c.clientset; cs != nil {
		if v, err := cs.Discovery().ServerVersion(); err == nil && v.GitVersion != "" {
			f.K8s, ok = v.GitVersion, true
		} else {
			miss("k8s")
		}
		if nodes, err := cs.CoreV1().Nodes().List(ctx, metav1.ListOptions{}); err == nil {
			n := len(nodes.Items)
			f.Nodes, ok = &n, true
			for _, node := range nodes.Items {
				if f.Region == "" {
					f.Region = node.Labels["topology.kubernetes.io/region"]
				}
				if f.Provider == "" {
					if scheme, _, found := strings.Cut(node.Spec.ProviderID, "://"); found {
						f.Provider = scheme
					}
				}
			}
		} else {
			miss("nodes")
		}
	} else {
		miss("k8s")
		miss("nodes")
	}

	deps := &appsv1.DeploymentList{}
	if err := c.client.List(ctx, deps); err == nil {
		ok = true
		f.Kuberik = controllerTag(deps.Items, "rollout-controller")
		if f.Kuberik == "" {
			miss("kuberik")
		}
		f.Flux = fluxVersion(deps.Items)
		if f.Flux == "" {
			miss("flux")
		}
	} else {
		miss("kuberik")
		miss("flux")
	}

	ks := &kustomizev1.KustomizationList{}
	if err := c.client.List(ctx, ks); err == nil {
		ok = true
		sus := false
		for _, k := range ks.Items {
			if k.Spec.Suspend {
				sus = true
				break
			}
		}
		f.FluxSuspended = &sus
	} else {
		miss("kustomizations")
	}

	if ok {
		f.LastContact = now.UTC().Format(time.RFC3339)
	}
	return f
}

// controllerTag is the image tag of the Deployment labelled
// app.kubernetes.io/name=<name>, preferring one named with a "controller"
// suffix; "" when there is none or its image carries no tag.
func controllerTag(deps []appsv1.Deployment, name string) string {
	var tags []string
	for _, d := range deps {
		if d.Labels["app.kubernetes.io/name"] != name {
			continue
		}
		for _, ct := range d.Spec.Template.Spec.Containers {
			if t := imageTag(ct.Image); t != "" {
				tags = append(tags, t)
				break
			}
		}
	}
	sort.Strings(tags)
	if len(tags) == 0 {
		return ""
	}
	return tags[0]
}

// fluxVersion reads flux-system's kustomize-controller (any Deployment of
// part-of=flux if that one is missing): the version label, else its image tag.
func fluxVersion(deps []appsv1.Deployment) string {
	best := ""
	for _, d := range deps {
		if d.Labels["app.kubernetes.io/part-of"] != "flux" {
			continue
		}
		v := d.Labels["app.kubernetes.io/version"]
		if v == "" && len(d.Spec.Template.Spec.Containers) > 0 {
			v = imageTag(d.Spec.Template.Spec.Containers[0].Image)
		}
		if v == "" {
			continue
		}
		if d.Name == "kustomize-controller" {
			return v
		}
		if best == "" {
			best = v
		}
	}
	return best
}

// imageTag is the tag of an image reference ("" when it has none; a digest
// after the tag is ignored).
func imageTag(image string) string {
	if i := strings.Index(image, "@"); i >= 0 {
		image = image[:i]
	}
	slash := strings.LastIndex(image, "/")
	if i := strings.LastIndex(image, ":"); i > slash {
		return image[i+1:]
	}
	return ""
}

// NewestSemver returns the highest of versions when EVERY one of them is a
// semantic version ("v1.2.3" / "1.2.3", optional -pre ignored for ordering of
// the core), else "". Tags that are not versions (commit hashes) give no
// "latest": comparing them would invent one.
func NewestSemver(versions []string) string {
	type sv struct {
		raw     string
		a, b, c int
	}
	var all []sv
	for _, v := range versions {
		core := strings.TrimPrefix(v, "v")
		core, _, _ = strings.Cut(core, "-")
		core, _, _ = strings.Cut(core, "+")
		parts := strings.Split(core, ".")
		if len(parts) != 3 {
			return ""
		}
		var n [3]int
		for i, p := range parts {
			x, err := strconv.Atoi(p)
			if err != nil {
				return ""
			}
			n[i] = x
		}
		all = append(all, sv{v, n[0], n[1], n[2]})
	}
	if len(all) == 0 {
		return ""
	}
	sort.SliceStable(all, func(i, j int) bool {
		x, y := all[i], all[j]
		if x.a != y.a {
			return x.a < y.a
		}
		if x.b != y.b {
			return x.b < y.b
		}
		return x.c < y.c
	})
	return all[len(all)-1].raw
}
