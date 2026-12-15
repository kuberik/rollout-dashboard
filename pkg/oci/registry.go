package oci

import (
	"archive/tar"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/google/go-containerregistry/pkg/crane"
	v1 "github.com/google/go-containerregistry/pkg/v1"
)

type File struct {
	Name    string
	Content []byte
}

// FluxConfigMediaType is the config media type `flux push artifact` writes: the
// one mark of an OCI artifact that holds Kubernetes manifests rather than a
// container image.
const FluxConfigMediaType = "application/vnd.cncf.flux.config.v1+json"

// MaxManifestBytes caps the unpacked size GetImageContents will hold. A
// manifests artifact is a few hundred KiB; anything near this is not one.
const MaxManifestBytes = 32 << 20

var (
	// ErrNotManifestArtifact: the tag is not a Flux manifests artifact (e.g. a
	// container image), so it has no manifests to show or diff.
	ErrNotManifestArtifact = errors.New("not a Flux manifests artifact")
	// ErrManifestTooLarge: the artifact unpacks past MaxManifestBytes.
	ErrManifestTooLarge = errors.New("manifests artifact is too large")
)

// IsManifestArtifact reports whether a raw image manifest is a Flux manifests
// artifact: its config (or OCI 1.1 artifactType) is FluxConfigMediaType.
// A container image's config is an image config, never that type.
func IsManifestArtifact(manifest []byte) (bool, error) {
	var m struct {
		ArtifactType string `json:"artifactType"`
		Config       struct {
			MediaType string `json:"mediaType"`
		} `json:"config"`
	}
	if err := json.Unmarshal(manifest, &m); err != nil {
		return false, fmt.Errorf("failed to unmarshal manifest: %w", err)
	}
	return m.ArtifactType == FluxConfigMediaType || m.Config.MediaType == FluxConfigMediaType, nil
}

// GetImageContents returns the files of a Flux manifests artifact. It reads
// the manifest first and pulls no layer unless the tag is one
// (ErrNotManifestArtifact otherwise): pulling a container image here would
// download and unpack the whole image into memory. The unpacked files are
// capped at MaxManifestBytes (ErrManifestTooLarge).
func GetImageContents(ctx context.Context, image, version string, opts ...crane.Option) ([]File, error) {
	ref := fmt.Sprintf("%s:%s", image, version)

	manifest, err := crane.Manifest(ref, opts...)
	if err != nil {
		return nil, fmt.Errorf("failed to fetch manifest: %w", err)
	}
	ok, err := IsManifestArtifact(manifest)
	if err != nil {
		return nil, err
	}
	if !ok {
		return nil, ErrNotManifestArtifact
	}

	img, err := crane.Pull(ref, opts...)
	if err != nil {
		return nil, fmt.Errorf("failed to pull image: %w", err)
	}
	layers, err := img.Layers()
	if err != nil {
		return nil, fmt.Errorf("failed to get image layers: %w", err)
	}

	var files []File
	budget := int64(MaxManifestBytes)
	for _, layer := range layers {
		layerFiles, err := readLayerFiles(layer, &budget)
		if err != nil {
			return nil, err
		}
		files = append(files, layerFiles...)
	}
	return files, nil
}

// readLayerFiles unpacks one layer's regular files, spending *budget bytes.
func readLayerFiles(layer v1.Layer, budget *int64) ([]File, error) {
	rc, err := layer.Uncompressed()
	if err != nil {
		return nil, fmt.Errorf("failed to get layer contents: %w", err)
	}
	defer rc.Close()

	var files []File
	tr := tar.NewReader(rc)
	for {
		header, err := tr.Next()
		if err == io.EOF {
			return files, nil
		}
		if err != nil {
			return nil, fmt.Errorf("failed to read tar header: %w", err)
		}
		if header.Typeflag != tar.TypeReg {
			continue
		}
		if header.Size > *budget {
			return nil, ErrManifestTooLarge
		}
		buf := new(bytes.Buffer)
		n, err := io.Copy(buf, io.LimitReader(tr, *budget+1))
		if err != nil {
			return nil, fmt.Errorf("failed to read file contents: %w", err)
		}
		if n > *budget {
			return nil, ErrManifestTooLarge
		}
		*budget -= n
		files = append(files, File{Name: header.Name, Content: buf.Bytes()})
	}
}

// GetImageAnnotations returns the annotations for a given image.
func GetImageAnnotations(ctx context.Context, image, version string, opts ...crane.Option) (map[string]string, error) {
	ref := fmt.Sprintf("%s:%s", image, version)

	// Get the manifest for the image
	manifestBytes, err := crane.Manifest(ref, opts...)
	if err != nil {
		return nil, fmt.Errorf("failed to get manifest: %w", err)
	}

	var manifest struct {
		Annotations map[string]string `json:"annotations"`
	}
	if err := json.Unmarshal(manifestBytes, &manifest); err != nil {
		return nil, fmt.Errorf("failed to unmarshal manifest: %w", err)
	}

	return manifest.Annotations, nil
}

// GetArtifactType returns the artifact/media type for the given image:tag by parsing the manifest.
// Preference order: manifest.artifactType (OCI 1.1 artifacts), then config.mediaType, then manifest.mediaType.
func GetArtifactType(ctx context.Context, image, version string, opts ...crane.Option) (string, error) {
	ref := fmt.Sprintf("%s:%s", image, version)

	manifestBytes, err := crane.Manifest(ref, opts...)
	if err != nil {
		return "", fmt.Errorf("failed to fetch manifest: %w", err)
	}

	var m struct {
		MediaType    string `json:"mediaType"`
		ArtifactType string `json:"artifactType"`
		Config       struct {
			MediaType string `json:"mediaType"`
		} `json:"config"`
	}
	if err := json.Unmarshal(manifestBytes, &m); err != nil {
		return "", fmt.Errorf("failed to unmarshal manifest: %w", err)
	}

	if m.ArtifactType != "" {
		return m.ArtifactType, nil
	}
	if m.Config.MediaType != "" {
		return m.Config.MediaType, nil
	}
	return m.MediaType, nil
}

// ListRepositoryTags returns all available tags from a Docker repository
func ListRepositoryTags(ctx context.Context, image string, opts ...crane.Option) ([]string, error) {
	// Use crane to list tags
	tags, err := crane.ListTags(image, opts...)
	if err != nil {
		return nil, fmt.Errorf("failed to list repository tags: %w", err)
	}

	return tags, nil
}
