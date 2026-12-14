package oci

import (
	"archive/tar"
	"bytes"
	"context"
	"errors"
	"io"
	"log"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/google/go-containerregistry/pkg/crane"
	"github.com/google/go-containerregistry/pkg/registry"
	v1 "github.com/google/go-containerregistry/pkg/v1"
	"github.com/google/go-containerregistry/pkg/v1/empty"
	"github.com/google/go-containerregistry/pkg/v1/mutate"
	"github.com/google/go-containerregistry/pkg/v1/random"
	"github.com/google/go-containerregistry/pkg/v1/static"
	"github.com/google/go-containerregistry/pkg/v1/types"
)

const fluxContentMediaType types.MediaType = "application/vnd.cncf.flux.content.v1.tar+gzip"

func testRegistry(t *testing.T) string {
	t.Helper()
	srv := httptest.NewServer(registry.New(registry.Logger(log.New(io.Discard, "", 0))))
	t.Cleanup(srv.Close)
	return strings.TrimPrefix(srv.URL, "http://")
}

func tarOf(t *testing.T, files map[string][]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	tw := tar.NewWriter(&buf)
	for name, content := range files {
		if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o644, Size: int64(len(content)), Typeflag: tar.TypeReg}); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write(content); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

// fluxArtifact builds what `flux push artifact` writes: a flux config media
// type and one layer holding the manifests.
func fluxArtifact(t *testing.T, files map[string][]byte) v1.Image {
	t.Helper()
	// An uncompressed layer keeps the test small; the reader only needs Uncompressed().
	layer := static.NewLayer(tarOf(t, files), types.MediaType("application/vnd.oci.image.layer.v1.tar"))
	img, err := mutate.Append(empty.Image, mutate.Addendum{Layer: layer, MediaType: fluxContentMediaType})
	if err != nil {
		t.Fatal(err)
	}
	img = mutate.MediaType(img, types.OCIManifestSchema1)
	return mutate.ConfigMediaType(img, FluxConfigMediaType)
}

func push(t *testing.T, img v1.Image, ref string) {
	t.Helper()
	if err := crane.Push(img, ref); err != nil {
		t.Fatal(err)
	}
}

func TestGetImageContents_ReadsAFluxManifestsArtifact(t *testing.T) {
	reg := testRegistry(t)
	push(t, fluxArtifact(t, map[string][]byte{"deploy.yaml": []byte("kind: Deployment\n")}), reg+"/app/manifests:v1")

	files, err := GetImageContents(context.Background(), reg+"/app/manifests", "v1")
	if err != nil {
		t.Fatal(err)
	}
	if len(files) != 1 || files[0].Name != "deploy.yaml" || string(files[0].Content) != "kind: Deployment\n" {
		t.Fatalf("unexpected files: %+v", files)
	}
}

// A container image must be refused from its manifest alone: no layer is
// pulled, so a multi-GB app image costs one small request, not its size in
// memory.
func TestGetImageContents_RefusesAContainerImageWithoutPullingLayers(t *testing.T) {
	reg := testRegistry(t)
	img, err := random.Image(1024, 2)
	if err != nil {
		t.Fatal(err)
	}
	push(t, img, reg+"/app:v1")

	_, err = GetImageContents(context.Background(), reg+"/app", "v1", crane.WithTransport(&blobGuard{t: t}))
	if !errors.Is(err, ErrNotManifestArtifact) {
		t.Fatalf("want ErrNotManifestArtifact, got %v", err)
	}
}

func TestGetImageContents_CapsUnpackedSize(t *testing.T) {
	reg := testRegistry(t)
	big := bytes.Repeat([]byte("a"), MaxManifestBytes+1)
	push(t, fluxArtifact(t, map[string][]byte{"big.yaml": big}), reg+"/app/manifests:big")

	_, err := GetImageContents(context.Background(), reg+"/app/manifests", "big")
	if !errors.Is(err, ErrManifestTooLarge) {
		t.Fatalf("want ErrManifestTooLarge, got %v", err)
	}
}

func TestIsManifestArtifact_OCIArtifactType(t *testing.T) {
	ok, err := IsManifestArtifact([]byte(`{"artifactType":"` + FluxConfigMediaType + `","config":{"mediaType":"application/vnd.oci.empty.v1+json"}}`))
	if err != nil || !ok {
		t.Fatalf("artifactType should mark a manifests artifact: ok=%v err=%v", ok, err)
	}
}

// blobGuard fails the test if anything fetches a blob (a layer or config).
type blobGuard struct{ t *testing.T }

func (g *blobGuard) RoundTrip(r *http.Request) (*http.Response, error) {
	if strings.Contains(r.URL.Path, "/blobs/") {
		g.t.Errorf("blob fetched for a container image: %s", r.URL.Path)
	}
	return http.DefaultTransport.RoundTrip(r)
}
